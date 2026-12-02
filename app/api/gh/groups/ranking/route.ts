import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, requireAuthUser } from "@/lib/gh/http";
import { getPeriodRange, isCapExceeded, focSecs, CAP_NOTICE_BODY } from "@/lib/gh/rules";
import { getDevStore, isDbConfigured } from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const periodParam = req.nextUrl.searchParams.get("period");
  const period: "d" | "w" | "m" =
    periodParam === "w" || periodParam === "m" ? periodParam : "d";
  const range = getPeriodRange(period);

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();

  // Current user's group (if any) to exclude
  const myMemberRows = await sql`
    select group_id from gh_group_members where user_id = ${userId}
  `;
  const myGroupId = myMemberRows[0]?.group_id ?? null;

  // Fetch other groups
  const groups = myGroupId
    ? await sql`select id, name from gh_groups where id != ${myGroupId}`
    : await sql`select id, name from gh_groups`;

  if (!groups.length) {
    return jsonResponse({ groups: [] });
  }

  const groupIds = groups.map((g: any) => g.id);

  // Fetch all members in those groups
  const memberRows = await sql`
    select group_id, user_id from gh_group_members where group_id = any(${groupIds})
  `;

  const membersByGroup = new Map<string, string[]>();
  const allMemberUserIds: string[] = [];

  for (const m of memberRows) {
    const gid = String(m.group_id);
    if (!membersByGroup.has(gid)) membersByGroup.set(gid, []);
    membersByGroup.get(gid)!.push(m.user_id);
    allMemberUserIds.push(m.user_id);
  }

  // Saved seconds for all these members in the period
  const savedMap = new Map<string, number>();
  if (allMemberUserIds.length > 0) {
    const savedTotals = await sql`
      select user_id, coalesce(sum(counted_seconds), 0) as total
      from gh_sessions
      where user_id = any(${allMemberUserIds})
        and status = 'saved'
        and study_day >= ${range.start}
        and study_day <= ${range.end}
      group by user_id
    `;
    for (const r of savedTotals) {
      savedMap.set(r.user_id, Number(r.total || 0));
    }
  }

  // Running sessions for live addition
  const runningMap = new Map<string, number>();
  if (allMemberUserIds.length > 0) {
    const runningSessions = await sql`
      select id, user_id, mode, pomo, started_at, study_day
      from gh_sessions
      where user_id = any(${allMemberUserIds}) and status = 'running'
    `;
    for (const s of runningSessions) {
      const elapsed = Math.max(0, (Date.now() - new Date(s.started_at).getTime()) / 1000);
      if (isCapExceeded(elapsed)) {
        await sql`update gh_sessions set status = 'discarded', ended_at = now() where id = ${s.id}`;
        await sql`insert into gh_notices (user_id, kind, body) values (${s.user_id}, 'cap_exceeded', ${CAP_NOTICE_BODY})`;
      } else {
        const sDay = s.study_day ? String(s.study_day).slice(0, 10) : "";
        if (sDay >= range.start && sDay <= range.end) {
          const liveSecs = Math.floor(
            s.mode === "pomo" && s.pomo ? focSecs(elapsed, s.pomo) : elapsed
          );
          runningMap.set(s.user_id, liveSecs);
        }
      }
    }
  }

  const results = groups.map((g: any) => {
    const gid = String(g.id);
    const members = membersByGroup.get(gid) || [];
    let totalSeconds = 0;
    for (const uid of members) {
      totalSeconds += (savedMap.get(uid) || 0) + (runningMap.get(uid) || 0);
    }
    return {
      name: g.name,
      members: members.length,
      seconds: totalSeconds,
    };
  });

  results.sort((a, b) => b.seconds - a.seconds);

  return jsonResponse({ groups: results });
    } catch (err) {
      console.warn("[api/gh/groups/ranking] DB fallback:", (err as Error).message);
    }
  }

  // Dev in-memory store fallback
  const store = getDevStore();
  const otherGroups: Array<{ name: string; members: number; seconds: number }> = [];
  for (const grp of store.groups.values()) {
    if (grp.members.some((m) => m.userId === userId)) continue;
    let totalSeconds = 0;
    for (const m of grp.members) {
      for (const s of store.sessions) {
        if (s.userId === m.userId && s.status === "saved" && s.studyDay >= range.start && s.studyDay <= range.end) {
          totalSeconds += s.countedSeconds;
        } else if (s.userId === m.userId && s.status === "running" && s.studyDay >= range.start && s.studyDay <= range.end) {
          const elapsed = Math.max(0, (Date.now() - new Date(s.startedAt).getTime()) / 1000);
          if (!isCapExceeded(elapsed)) {
            totalSeconds += Math.floor(s.mode === "pomo" && s.pomo ? focSecs(elapsed, s.pomo) : elapsed);
          }
        }
      }
    }
    otherGroups.push({
      name: grp.name,
      members: grp.members.length,
      seconds: totalSeconds,
    });
  }
  otherGroups.sort((a, b) => b.seconds - a.seconds);
  return jsonResponse({ groups: otherGroups });
}
