import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { clerkClient } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { errorResponse, gzipJsonResponse, requireAuthUser } from "@/lib/gh/http";
import {
  getStudyDay,
  getPeriodRange,
  isCapExceeded,
  focSecs,
  pst,
  toDateKey,
  CAP_NOTICE_BODY,
} from "@/lib/gh/rules";
import type { LeaderboardRow } from "@/lib/gh/types";
import { getDevStore, syncDevProfileFromClerk } from "@/lib/gh/devStore";
import { leaderboardCache } from "@/lib/gh/syncCache";

export const dynamic = "force-dynamic";

const CLERK_USER_CACHE_MS = 6 * 60 * 60 * 1000; // 6 hours instead of 5 mins
const verifiedClerkUsers = new Map<string, number>();

type BaseRow = Omit<LeaderboardRow, "isMe"> & { userId: string };
const LEADERBOARD_TTL_MS = 30_000; // 30s shared cache across all 500 users
const LEADERBOARD_CACHE_CONTROL = "private, max-age=15, stale-while-revalidate=30";

function buildLeaderboardResponse(
  req: NextRequest,
  rows: LeaderboardRow[],
  prevChampUserId: string | null
): NextResponse {
  const payload = { rows, prevChampUserId };
  const hash = createHash("sha1")
    .update(JSON.stringify(payload))
    .digest("base64url")
    .slice(0, 16);
  const etag = `W/"${hash}"`;

  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        etag,
        "cache-control": LEADERBOARD_CACHE_CONTROL,
        vary: "Accept-Encoding",
      },
    });
  }

  return gzipJsonResponse(req, payload, {
    cacheControl: LEADERBOARD_CACHE_CONTROL,
    etag,
  });
}

function getPreviousPeriodRange(period: "d" | "w" | "m"): { start: string; end: string } {
  if (period === "d") {
    const yesterday = getStudyDay(Date.now() - 86400_000);
    return { start: yesterday, end: yesterday };
  }
  const currentRange = getPeriodRange(period);
  if (period === "w") {
    const [y, m, d] = currentRange.start.split("-").map(Number);
    const prevEnd = new Date(Date.UTC(y, m - 1, d - 1));
    const prevStart = new Date(Date.UTC(y, m - 1, d - 7));
    return {
      start: prevStart.toISOString().slice(0, 10),
      end: prevEnd.toISOString().slice(0, 10),
    };
  }
  // period === "m"
  const [y, m] = currentRange.start.split("-").map(Number);
  const prevStart = new Date(Date.UTC(y, m - 2, 1));
  const prevEnd = new Date(Date.UTC(y, m - 1, 0));
  return {
    start: prevStart.toISOString().slice(0, 10),
    end: prevEnd.toISOString().slice(0, 10),
  };
}

export async function GET(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId: currentUserId } = authResult;

  const periodParam = req.nextUrl.searchParams.get("period");
  const period: "d" | "w" | "m" =
    periodParam === "w" || periodParam === "m" ? periodParam : "d";

  const now = Date.now();
  const cached = leaderboardCache.get(period);
  if (cached && cached.expiresAt > now) {
    const rows: LeaderboardRow[] = cached.baseRows.map((row) => ({
      ...row,
      isMe: row.userId === currentUserId,
    }));
    return buildLeaderboardResponse(req, rows, cached.prevChampUserId);
  }

  const range = getPeriodRange(period);
  const serverNow = new Date().toISOString();

  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await ensureSchema();
      const sql = db();

      const profiles = await sql`
        select user_id, username, display_name, avatar_hue, avatar_url
        from gh_profiles
        where is_deleted = false
      `;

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

      const unsortedRows = visibleProfiles.map((p) => ({
        userId: p.user_id,
        username: p.username,
        displayName: p.display_name,
        avatarHue: Number(p.avatar_hue),
        avatarUrl: p.avatar_url ?? null,
        seconds: secondsByUser.get(p.user_id) || 0,
        live: liveUsers.has(p.user_id),
        liveFocus: liveFocusUsers.has(p.user_id),
      }));

      unsortedRows.sort((a, b) => {
        if (b.seconds !== a.seconds) return b.seconds - a.seconds;
        return a.username.localeCompare(b.username);
      });

      const baseRows: BaseRow[] = unsortedRows.map((r, idx) => ({
        rank: idx + 1,
        ...r,
      }));

      const prevRange = getPreviousPeriodRange(period);
      const visibleIds = visibleProfiles.map((p) => p.user_id);
      const prevChampRows =
        visibleIds.length > 0
          ? await sql`
              select s.user_id, coalesce(sum(s.counted_seconds), 0) as total_seconds
              from gh_sessions s
              where s.status = 'saved'
                and s.user_id = any(${visibleIds})
                and s.study_day >= ${prevRange.start}
                and s.study_day <= ${prevRange.end}
              group by s.user_id
              having coalesce(sum(s.counted_seconds), 0) > 0
              order by total_seconds desc, min(s.started_at) asc
              limit 1
            `
          : [];
      const prevChampUserId: string | null = prevChampRows[0]?.user_id ?? null;

      leaderboardCache.set(period, {
        expiresAt: now + LEADERBOARD_TTL_MS,
        baseRows,
        prevChampUserId,
        start: range.start,
        end: range.end,
        serverNow,
      });

      const rows: LeaderboardRow[] = baseRows.map((row) => ({
        ...row,
        isMe: row.userId === currentUserId,
      }));

      return buildLeaderboardResponse(req, rows, prevChampUserId);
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

  const prevRange = getPreviousPeriodRange(period);
  const prevByUser = new Map<string, { sec: number; earliestMs: number }>();
  for (const s of store.sessions) {
    if (s.status === "saved" && s.studyDay >= prevRange.start && s.studyDay <= prevRange.end) {
      const startedMs = new Date(s.startedAt).getTime();
      const prev = prevByUser.get(s.userId);
      prevByUser.set(s.userId, {
        sec: (prev?.sec || 0) + s.countedSeconds,
        earliestMs: prev ? Math.min(prev.earliestMs, startedMs) : startedMs,
      });
    }
  }
  let prevChampUserId: string | null = null;
  let prevChampBest = 0;
  let prevChampEarliest = Infinity;
  for (const p of store.profiles.values()) {
    const entry = prevByUser.get(p.userId);
    if (!entry || entry.sec <= 0) continue;
    if (
      entry.sec > prevChampBest ||
      (entry.sec === prevChampBest && entry.earliestMs < prevChampEarliest)
    ) {
      prevChampBest = entry.sec;
      prevChampEarliest = entry.earliestMs;
      prevChampUserId = p.userId;
    }
  }

  const devUnsorted = Array.from(store.profiles.values()).map((p) => ({
    userId: p.userId,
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

  const rows: LeaderboardRow[] = devUnsorted.map((r, idx) => ({
    rank: idx + 1,
    ...r,
  }));

  return buildLeaderboardResponse(req, rows, prevChampUserId);
}
