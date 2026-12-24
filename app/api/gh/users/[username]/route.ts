import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { gzipJsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { getStudyDay, getPeriodRange, isCapExceeded, focSecs, CAP_NOTICE_BODY, normalizeSubjects } from "@/lib/gh/rules";
import { getDevStore, isDbConfigured, syncDevProfileFromClerk, getDevGroupForUser } from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ username: string }> }
) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId: currentUserId } = authResult;

  const { username } = await params;
  if (!username) return errorResponse("Username is required.", 400);

  const clean = username.trim().toLowerCase();
  const previewPublic = req.nextUrl.searchParams.get("preview") === "public";
  const currentStudyDay = getStudyDay();
  const weekRange = getPeriodRange("w");
  const monthRange = getPeriodRange("m");

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();

      const profileRows = await sql`
        select user_id, username, display_name, avatar_hue, avatar_url, stats_hidden, subjects
        from gh_profiles
        where username = ${clean}
      `;
      if (!profileRows.length) {
        return errorResponse("User not found.", 404);
      }

      const p = profileRows[0];
      const targetUserId = p.user_id;
      const isMe = targetUserId === currentUserId;
      const statsHidden = Boolean(p.stats_hidden);

      // Check live status
      let live = false;
      let liveFocus = 0;
      let liveSubject = 0;
      const runningRows = await sql`
        select id, subject, mode, pomo, started_at
        from gh_sessions
        where user_id = ${targetUserId} and status = 'running'
      `;
      if (runningRows.length > 0) {
        const s = runningRows[0];
        const elapsed = Math.max(0, (Date.now() - new Date(s.started_at).getTime()) / 1000);
        if (isCapExceeded(elapsed)) {
          await sql`update gh_sessions set status = 'discarded', ended_at = now() where id = ${s.id}`;
          await sql`insert into gh_notices (user_id, kind, body) values (${targetUserId}, 'cap_exceeded', ${CAP_NOTICE_BODY})`;
        } else {
          live = true;
          liveSubject = Number(s.subject);
          liveFocus = Math.floor(
            s.mode === "pomo" && s.pomo ? focSecs(elapsed, s.pomo) : elapsed
          );
        }
      }

      let inMyGroup = false;
      const myGroupRows = await sql`
        select group_id from gh_group_members where user_id = ${currentUserId}
      `;
      if (myGroupRows.length > 0) {
        const targetGroupRows = await sql`
          select 1 from gh_group_members
          where user_id = ${targetUserId} and group_id = ${myGroupRows[0].group_id}
        `;
        inMyGroup = targetGroupRows.length > 0;
      }

      if (statsHidden && (!isMe || previewPublic)) {
        return gzipJsonResponse(req, {
          username: p.username,
          displayName: p.display_name,
          avatarHue: Number(p.avatar_hue),
          avatarUrl: p.avatar_url ?? null,
          live,
          isMe,
          statsHidden: true,
          statsVisible: false,
          inMyGroup,
        });
      }

      const todaySaved = await sql`
        select coalesce(sum(counted_seconds), 0) as total
        from gh_sessions
        where user_id = ${targetUserId} and study_day = ${currentStudyDay} and status = 'saved'
      `;
      const weekSaved = await sql`
        select coalesce(sum(counted_seconds), 0) as total
        from gh_sessions
        where user_id = ${targetUserId}
          and study_day >= ${weekRange.start}
          and study_day <= ${weekRange.end}
          and status = 'saved'
      `;
      const monthSaved = await sql`
        select coalesce(sum(counted_seconds), 0) as total
        from gh_sessions
        where user_id = ${targetUserId}
          and study_day >= ${monthRange.start}
          and study_day <= ${monthRange.end}
          and status = 'saved'
      `;

      let todaySec = Number(todaySaved[0]?.total || 0);
      let weekSec = Number(weekSaved[0]?.total || 0);
      let monthSec = Number(monthSaved[0]?.total || 0);

      if (live) {
        todaySec += liveFocus;
        weekSec += liveFocus;
        monthSec += liveFocus;
      }

            const subjectRows = await sql`
        select
          subject,
          coalesce(sum(case when study_day = ${currentStudyDay} then counted_seconds else 0 end), 0) as day_total,
          coalesce(sum(case when study_day >= ${weekRange.start} and study_day <= ${weekRange.end} then counted_seconds else 0 end), 0) as week_total,
          coalesce(sum(counted_seconds), 0) as month_total
        from gh_sessions
        where user_id = ${targetUserId}
          and study_day >= ${monthRange.start}
          and study_day <= ${monthRange.end}
          and status = 'saved'
        group by subject
      `;
      const subjectBreakdownDay = new Array(12).fill(0);
      const subjectBreakdown = new Array(12).fill(0);
      const subjectBreakdownMonth = new Array(12).fill(0);

      for (const r of subjectRows) {
        const idx = Number(r.subject);
        if (idx >= 0 && idx < 12) {
          subjectBreakdownDay[idx] = Number(r.day_total || 0);
          subjectBreakdown[idx] = Number(r.week_total || 0);
          subjectBreakdownMonth[idx] = Number(r.month_total || 0);
        }
      }
      if (live && liveSubject >= 0 && liveSubject < 12) {
        subjectBreakdownDay[liveSubject] += liveFocus;
        subjectBreakdown[liveSubject] += liveFocus;
        subjectBreakdownMonth[liveSubject] += liveFocus;
      }

      const qRows = await sql`
        select n from gh_questions
        where user_id = ${targetUserId} and study_day = ${currentStudyDay}
      `;
      const questionsToday = Number(qRows[0]?.n || 0);

      const allWeekRows = await sql`
        select user_id, coalesce(sum(counted_seconds), 0) as total
        from gh_sessions
        where status = 'saved'
          and study_day >= ${weekRange.start}
          and study_day <= ${weekRange.end}
        group by user_id
      `;
      const weekMap = new Map<string, number>();
      for (const r of allWeekRows) {
        weekMap.set(r.user_id, Number(r.total || 0));
      }
      if (live) {
        weekMap.set(targetUserId, (weekMap.get(targetUserId) || 0) + liveFocus);
      }
      const sortedUsers = Array.from(weekMap.entries()).sort((a, b) => b[1] - a[1]);
      const userRankIndex = sortedUsers.findIndex(([uid]) => uid === targetUserId);
      const weekRank = userRankIndex >= 0 ? userRankIndex + 1 : 1;

      const distinctDays = await sql`
        select distinct study_day
        from gh_sessions
        where user_id = ${targetUserId} and status = 'saved'
        order by study_day desc
        limit 60
      `;
      const studiedDates = new Set(distinctDays.map((d: any) => String(d.study_day).slice(0, 10)));
      if (live) studiedDates.add(currentStudyDay);

      let streak = 0;
      let checkDate = new Date(`${currentStudyDay}T00:00:00.000Z`);
      if (!studiedDates.has(checkDate.toISOString().slice(0, 10))) {
        checkDate = new Date(checkDate.getTime() - 86400000);
      }
      while (studiedDates.has(checkDate.toISOString().slice(0, 10))) {
        streak++;
        checkDate = new Date(checkDate.getTime() - 86400000);
      }

      const avgRows = await sql`
        select coalesce(avg(counted_seconds), 0) as avg_sec
        from gh_sessions
        where user_id = ${targetUserId} and status = 'saved'
      `;
      const avgSessionSeconds = Math.round(Number(avgRows[0]?.avg_sec || 0));

      return gzipJsonResponse(req, {
        username: p.username,
        displayName: p.display_name,
        avatarHue: Number(p.avatar_hue),
        avatarUrl: p.avatar_url ?? null,
        live,
        isMe,
        statsHidden,
        statsVisible: true,
        today: Number((todaySec / 3600).toFixed(1)),
        week: Number((weekSec / 3600).toFixed(1)),
        month: Number((monthSec / 3600).toFixed(1)),
        weekRank,
        streak,
        avgSessionSeconds,
        questionsToday,
        subjects: normalizeSubjects(p.subjects),
        subjectBreakdown,
        subjectBreakdownDay,
        subjectBreakdownMonth,
        inMyGroup,
      });
    } catch (err) {
      console.warn("[api/gh/users] Database lookup failed:", (err as Error).message);
      return errorResponse("Profile service is temporarily unavailable.", 503);
    }
  }

  if (process.env.NODE_ENV === "production") {
    return errorResponse("Profile database is not configured.", 503);
  }

  // Dev in-memory store fallback
  await syncDevProfileFromClerk(currentUserId);
  const store = getDevStore();
  let targetProfile = null;
  for (const prof of store.profiles.values()) {
    if (prof.username.toLowerCase() === clean) {
      targetProfile = prof;
      break;
    }
  }
  if (!targetProfile) {
    return errorResponse("User not found.", 404);
  }

  const targetUserId = targetProfile.userId;
  const isMe = targetUserId === currentUserId;
  const statsHidden = Boolean(targetProfile.statsHidden);

  let live = false;
  let liveFocus = 0;
  let liveSubject = 0;
  const active = store.sessions.find((s) => s.userId === targetUserId && s.status === "running");
  if (active) {
    const elapsed = Math.max(0, (Date.now() - new Date(active.startedAt).getTime()) / 1000);
    if (!isCapExceeded(elapsed)) {
      live = true;
      liveSubject = active.subject;
      liveFocus = Math.floor(
        active.mode === "pomo" && active.pomo ? focSecs(elapsed, active.pomo) : elapsed
      );
    }
  }

  const myGrp = getDevGroupForUser(currentUserId);
  const inMyGroup = Boolean(myGrp && myGrp.members.some((m) => m.userId === targetUserId));

  if (statsHidden && (!isMe || previewPublic)) {
    return gzipJsonResponse(req, {
      username: targetProfile.username,
      displayName: targetProfile.displayName,
      avatarHue: targetProfile.avatarHue,
      avatarUrl: targetProfile.avatarUrl ?? null,
      live,
      isMe,
      statsHidden: true,
      statsVisible: false,
      inMyGroup,
    });
  }

  let todaySec = 0;
  let weekSec = 0;
  let monthSec = 0;
  const subjectBreakdownDay = new Array(12).fill(0);
  const subjectBreakdown = new Array(12).fill(0);
  const subjectBreakdownMonth = new Array(12).fill(0);
  let savedCount = 0;
  let savedTotal = 0;
  const studiedDates = new Set<string>();

  for (const s of store.sessions) {
    if (s.userId === targetUserId && s.status === "saved") {
      savedCount++;
      savedTotal += s.countedSeconds;
      studiedDates.add(s.studyDay);
      if (s.studyDay === currentStudyDay) {
        todaySec += s.countedSeconds;
        if (s.subject >= 0 && s.subject < 12) subjectBreakdownDay[s.subject] += s.countedSeconds;
      }
      if (s.studyDay >= weekRange.start && s.studyDay <= weekRange.end) {
        weekSec += s.countedSeconds;
        if (s.subject >= 0 && s.subject < 12) subjectBreakdown[s.subject] += s.countedSeconds;
      }
      if (s.studyDay >= monthRange.start && s.studyDay <= monthRange.end) {
        monthSec += s.countedSeconds;
        if (s.subject >= 0 && s.subject < 12) subjectBreakdownMonth[s.subject] += s.countedSeconds;
      }
    }
  }

  if (live) {
    todaySec += liveFocus;
    weekSec += liveFocus;
    monthSec += liveFocus;
    if (liveSubject >= 0 && liveSubject < 12) {
      subjectBreakdownDay[liveSubject] += liveFocus;
      subjectBreakdown[liveSubject] += liveFocus;
      subjectBreakdownMonth[liveSubject] += liveFocus;
    }
    studiedDates.add(currentStudyDay);
  }

  let streak = 0;
  let checkDate = new Date(`${currentStudyDay}T00:00:00.000Z`);
  if (!studiedDates.has(checkDate.toISOString().slice(0, 10))) {
    checkDate = new Date(checkDate.getTime() - 86400000);
  }
  while (studiedDates.has(checkDate.toISOString().slice(0, 10))) {
    streak++;
    checkDate = new Date(checkDate.getTime() - 86400000);
  }

  const questionsToday = store.questions.get(`${targetUserId}:${currentStudyDay}`) ?? 0;
  const avgSessionSeconds = savedCount > 0 ? Math.round(savedTotal / savedCount) : 0;

  return gzipJsonResponse(req, {
    username: targetProfile.username,
    displayName: targetProfile.displayName,
    avatarHue: targetProfile.avatarHue,
    avatarUrl: targetProfile.avatarUrl ?? null,
    live,
    isMe,
    statsHidden,
    statsVisible: true,
    today: Number((todaySec / 3600).toFixed(1)),
    week: Number((weekSec / 3600).toFixed(1)),
    month: Number((monthSec / 3600).toFixed(1)),
    weekRank: 1,
    streak,
    avgSessionSeconds,
    questionsToday,
    subjects: normalizeSubjects(targetProfile.subjects),
    subjectBreakdown,
    subjectBreakdownDay,
    subjectBreakdownMonth,
    inMyGroup,
  });
}
