import { NextRequest } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { errorResponse, jsonResponse, requireAuthUser } from "@/lib/gh/http";
import {
  getPeriodRange,
  isCapExceeded,
  focSecs,
  pst,
  toDateKey,
  CAP_NOTICE_BODY,
} from "@/lib/gh/rules";
import type { LeaderboardRow } from "@/lib/gh/types";
import { getDevStore, isDbConfigured, syncDevProfileFromClerk } from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

const CLERK_USER_CACHE_MS = 5 * 60 * 1000;
const verifiedClerkUsers = new Map<string, number>();

export async function GET(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId: currentUserId } = authResult;

  const periodParam = req.nextUrl.searchParams.get("period");
  const period: "d" | "w" | "m" =
    periodParam === "w" || periodParam === "m" ? periodParam : "d";

  const range = getPeriodRange(period);
  const serverNow = new Date().toISOString();

  let rows: LeaderboardRow[] = [];

  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await ensureSchema();
      const sql = db();

      // 1. Fetch all profiles
      const profiles = await sql`
        select user_id, username, display_name, avatar_hue, avatar_url
        from gh_profiles
        where is_deleted = false
      `;

      const now = Date.now();
      const profilesToVerify = profiles.filter(
        (profile) => (verifiedClerkUsers.get(profile.user_id) ?? 0) <= now
      );
      if (profilesToVerify.length > 0) {
        const activeUserIds = new Set<string>();
        try {
          const clerk = await clerkClient();
          for (let offset = 0; offset < profilesToVerify.length; offset += 100) {
            const batch = profilesToVerify.slice(offset, offset + 100);
            const result = await clerk.users.getUserList({
              userId: batch.map((profile) => profile.user_id),
              limit: batch.length,
            });
            for (const user of result.data) activeUserIds.add(user.id);
          }
        } catch (err) {
          console.warn("[api/gh/leaderboard] Clerk profile check failed:", (err as Error).message);
          return errorResponse("Leaderboard profiles could not be verified.", 503);
        }

        const deletedUserIds = profilesToVerify
          .filter((profile) => !activeUserIds.has(profile.user_id))
          .map((profile) => profile.user_id);
        for (const userId of activeUserIds) {
          verifiedClerkUsers.set(userId, now + CLERK_USER_CACHE_MS);
        }
        if (deletedUserIds.length > 0) {
          await sql`
            update gh_profiles
            set is_deleted = true
            where user_id = any(${deletedUserIds})
          `;
        }
      }

      const visibleProfiles = profiles.filter(
        (profile) => (verifiedClerkUsers.get(profile.user_id) ?? 0) > now
      );

  // 2. Fetch saved session totals within the period range
  const savedTotals = await sql`
    select user_id, coalesce(sum(counted_seconds), 0) as total_seconds
    from gh_sessions
    where status = 'saved'
      and study_day >= ${range.start}
      and study_day <= ${range.end}
    group by user_id
  `;

  const secondsByUser = new Map<string, number>();
  for (const row of savedTotals) {
    secondsByUser.set(row.user_id, Number(row.total_seconds || 0));
  }

  // 3. Fetch running sessions and check for cap / add live time
  const runningSessions = await sql`
    select id, user_id, subject, mode, pomo, started_at, study_day
    from gh_sessions
    where status = 'running'
  `;

  const liveUsers = new Set<string>();
  const liveFocusUsers = new Set<string>();

  for (const s of runningSessions) {
    const startedMs = new Date(s.started_at).getTime();
    const elapsedSecs = Math.max(0, (Date.now() - startedMs) / 1000);

    if (isCapExceeded(elapsedSecs)) {
      // 5-hour discard
      await sql`
        update gh_sessions
        set status = 'discarded', ended_at = now()
        where id = ${s.id}
      `;
      await sql`
        insert into gh_notices (user_id, kind, body)
        values (${s.user_id}, 'cap_exceeded', ${CAP_NOTICE_BODY})
      `;
    } else {
      liveUsers.add(s.user_id);
      // If the running session's study_day falls within period range, add live focus time
      const sessionDay = toDateKey(s.study_day);
      if (sessionDay >= range.start && sessionDay <= range.end) {
        const inFocus = s.mode !== "pomo" || !s.pomo || pst(elapsedSecs, s.pomo).foc === 1;
        if (inFocus) liveFocusUsers.add(s.user_id);
        const liveSeconds = Math.floor(
          s.mode === "pomo" && s.pomo
            ? focSecs(elapsedSecs, s.pomo)
            : elapsedSecs
        );
        const existing = secondsByUser.get(s.user_id) || 0;
        secondsByUser.set(s.user_id, existing + liveSeconds);
      }
    }
  }

  // 4. Build leaderboard rows
  const unsortedRows = visibleProfiles.map((p) => {
    const seconds = secondsByUser.get(p.user_id) || 0;
    const live = liveUsers.has(p.user_id);
    const isMe = p.user_id === currentUserId;

    return {
      username: p.username,
      displayName: p.display_name,
      avatarHue: Number(p.avatar_hue),
      avatarUrl: p.avatar_url ?? null,
      seconds,
      live,
      liveFocus: liveFocusUsers.has(p.user_id),
      isMe,
    };
  });

  // Sort by seconds descending, then by username ascending
  unsortedRows.sort((a, b) => {
    if (b.seconds !== a.seconds) return b.seconds - a.seconds;
    return a.username.localeCompare(b.username);
  });

      rows = unsortedRows.map((r, idx) => ({
        rank: idx + 1,
        ...r,
      }));
      return jsonResponse({
        rows,
        start: range.start,
        end: range.end,
        serverNow,
      });
    }
  } catch (err) {
    console.warn("[api/gh/leaderboard] Error:", (err as Error).message);
  }

  // Dev in-memory store fallback
  await syncDevProfileFromClerk(currentUserId);
  const store = getDevStore();
  const secondsByUser = new Map<string, number>();
  const liveUsers = new Set<string>();
  const liveFocusUsers = new Set<string>();

  for (const s of store.sessions) {
    if (s.status === "saved" && s.studyDay >= range.start && s.studyDay <= range.end) {
      secondsByUser.set(s.userId, (secondsByUser.get(s.userId) || 0) + s.countedSeconds);
    } else if (s.status === "running") {
      const elapsedSecs = Math.max(0, (Date.now() - new Date(s.startedAt).getTime()) / 1000);
      if (isCapExceeded(elapsedSecs)) {
        s.status = "discarded";
        s.endedAt = new Date().toISOString();
      } else {
        liveUsers.add(s.userId);
        if (s.studyDay >= range.start && s.studyDay <= range.end) {
          const inFocus = s.mode !== "pomo" || !s.pomo || pst(elapsedSecs, s.pomo).foc === 1;
          if (inFocus) liveFocusUsers.add(s.userId);
          const liveSecs = Math.floor(
            s.mode === "pomo" && s.pomo ? focSecs(elapsedSecs, s.pomo) : elapsedSecs
          );
          secondsByUser.set(s.userId, (secondsByUser.get(s.userId) || 0) + liveSecs);
        }
      }
    }
  }

  const devUnsorted = Array.from(store.profiles.values()).map((p) => ({
    username: p.username,
    displayName: p.displayName,
    avatarHue: p.avatarHue,
    avatarUrl: p.avatarUrl ?? null,
    seconds: secondsByUser.get(p.userId) || 0,
    live: liveUsers.has(p.userId),
    liveFocus: liveFocusUsers.has(p.userId),
    isMe: p.userId === currentUserId,
  }));

  devUnsorted.sort((a, b) => {
    if (b.seconds !== a.seconds) return b.seconds - a.seconds;
    return a.username.localeCompare(b.username);
  });

  rows = devUnsorted.map((r, idx) => ({
    rank: idx + 1,
    ...r,
  }));

  return jsonResponse({
    rows,
    start: range.start,
    end: range.end,
    serverNow,
  });
}
