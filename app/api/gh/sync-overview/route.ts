import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { requireAuthUser, gzipJsonResponse } from "@/lib/gh/http";
import { getStudyDay, isCapExceeded, focSecs, normalizeSubjects, DEFAULT_SUBJECTS, toDateKey } from "@/lib/gh/rules";
import type { GhSubject } from "@/lib/gh/types";
import { getDevStore } from "@/lib/gh/devStore";
import { getSyncOverviewCache, setSyncOverviewCache } from "@/lib/gh/syncCache";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const cachedPayload = getSyncOverviewCache<Record<string, unknown>>(userId);
  if (cachedPayload) {
    return gzipJsonResponse(req, cachedPayload);
  }

  const currentStudyDay = getStudyDay();

  let todaySec = 0;
  let liveSec = 0;
  let todayQuestions = 0;
  let dailyGoalH: number | null = null;
  let qTarget: number | null = null;
  let subjects: GhSubject[] = DEFAULT_SUBJECTS.map((s) => ({ ...s }));
  let streak = 0;
  const history: Record<string, { min: number; q: number }> = {};
  const sessions: Array<{
    id: string;
    startedAtMs: number;
    minutes: number;
    subject: number;
    studyDay: string;
  }> = [];

  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await ensureSchema();
      const sql = db();

      // 1. Saved sessions for past 60 days (used to sync into BTracker S.log)
      const savedRows = await sql`
        select id, subject, counted_seconds, started_at, study_day
        from gh_sessions
        where user_id = ${userId}
          and status = 'saved'
          and counted_seconds >= 60
          and study_day >= current_date - interval '60 days'
        order by started_at asc
      `;
      for (const r of savedRows) {
        const d = toDateKey(r.study_day);
        if (!d) continue;
        const sec = Number(r.counted_seconds || 0);
        const min = Math.max(1, Math.round(sec / 60));
        if (d === currentStudyDay) todaySec += sec;
        if (!history[d]) history[d] = { min: 0, q: 0 };
        history[d].min += min;
        const startedMs = r.started_at
          ? new Date(r.started_at).getTime()
          : new Date(`${d}T12:00:00.000Z`).getTime();
        sessions.push({
          id: String(r.id),
          startedAtMs: Number.isFinite(startedMs) ? startedMs : Date.now(),
          minutes: min,
          subject: Number(r.subject ?? 0),
          studyDay: d,
        });
      }

      // 2. Active running session focus seconds
      const running = await sql`
        select id, mode, pomo, started_at
        from gh_sessions
        where user_id = ${userId} and status = 'running'
      `;
      if (running.length > 0) {
        const s = running[0];
        const elapsed = Math.max(0, (Date.now() - new Date(s.started_at).getTime()) / 1000);
        if (!isCapExceeded(elapsed)) {
          liveSec = Math.floor(
            s.mode === "pomo" && s.pomo ? focSecs(elapsed, s.pomo) : elapsed
          );
          todaySec += liveSec;
        }
      }

      // 3. Questions today
      const qRow = await sql`
        select n from gh_questions
        where user_id = ${userId} and study_day = ${currentStudyDay}
      `;
      if (qRow.length > 0) {
        todayQuestions = Number(qRow[0].n || 0);
      }

      const profileGoals = await sql`
        select daily_goal_h, q_target, subjects from gh_profiles where user_id = ${userId}
      `;
      if (profileGoals.length > 0) {
        dailyGoalH = Number(profileGoals[0].daily_goal_h);
        qTarget = Number(profileGoals[0].q_target);
        subjects = normalizeSubjects(profileGoals[0].subjects);
      }
      // 4. Streak calculation
      const distinctDays = await sql`
        select distinct study_day
        from gh_sessions
        where user_id = ${userId} and status = 'saved'
        order by study_day desc
        limit 60
      `;
      const studiedDates = new Set(distinctDays.map((d: any) => toDateKey(d.study_day)).filter(Boolean));
      if (todaySec > 0) studiedDates.add(currentStudyDay);

      let checkDate = new Date(`${currentStudyDay}T00:00:00.000Z`);
      if (!studiedDates.has(checkDate.toISOString().slice(0, 10))) {
        checkDate = new Date(checkDate.getTime() - 86400000);
      }
      while (studiedDates.has(checkDate.toISOString().slice(0, 10))) {
        streak++;
        checkDate = new Date(checkDate.getTime() - 86400000);
      }

      const pastQuestions = await sql`
        select study_day, n
        from gh_questions
        where user_id = ${userId}
          and study_day >= current_date - interval '60 days'
      `;
      for (const r of pastQuestions) {
        const d = toDateKey(r.study_day);
        if (!d) continue;
        if (!history[d]) history[d] = { min: 0, q: 0 };
        history[d].q = Number(r.n || 0);
      }
    } else {
      const store = getDevStore();
      const profile = store.profiles.get(userId);
      if (profile) {
        dailyGoalH = profile.dailyGoalH;
        qTarget = profile.qTarget;
        subjects = normalizeSubjects(profile.subjects);
      }
      for (const s of store.sessions) {
        if (s.userId === userId && s.status === "saved" && s.countedSeconds >= 60) {
          const min = Math.max(1, Math.round(s.countedSeconds / 60));
          if (s.studyDay === currentStudyDay) todaySec += s.countedSeconds;
          if (!history[s.studyDay]) history[s.studyDay] = { min: 0, q: 0 };
          history[s.studyDay].min += min;
          sessions.push({
            id: String(s.id),
            startedAtMs: new Date(s.startedAt).getTime(),
            minutes: min,
            subject: Number(s.subject ?? 0),
            studyDay: s.studyDay,
          });
        } else if (s.userId === userId && s.status === "running") {
          const elapsed = Math.max(0, (Date.now() - new Date(s.startedAt).getTime()) / 1000);
          if (!isCapExceeded(elapsed)) {
            liveSec = Math.floor(s.mode === "pomo" && s.pomo ? focSecs(elapsed, s.pomo) : elapsed);
            todaySec += liveSec;
          }
        }
      }
      todayQuestions = store.questions.get(`${userId}:${currentStudyDay}`) ?? 0;
      for (const [k, n] of store.questions.entries()) {
        if (k.startsWith(`${userId}:`)) {
          const d = k.slice(userId.length + 1);
          if (!history[d]) history[d] = { min: 0, q: 0 };
          history[d].q = Number(n || 0);
        }
      }
      if (todaySec > 0) streak = 1;
    }
  } catch (err) {
    console.warn("[api/gh/sync-overview] Error:", (err as Error).message);
  }

  const todayMinutes = Math.round(todaySec / 60);
  const liveMinutes = Math.round(liveSec / 60);

  history[currentStudyDay] = {
    min: todayMinutes,
    q: todayQuestions,
  };

  const payload = {
    todayMinutes,
    liveMinutes,
    todayQuestions,
    dailyGoalH,
    qTarget,
    subjects,
    streak,
    history,
    sessions,
    currentStudyDay,
  };
  setSyncOverviewCache(userId, payload);
  return gzipJsonResponse(req, payload);
}
