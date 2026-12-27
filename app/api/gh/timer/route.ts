import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import {
  isValidSubject,
  getStudyDay,
  getPeriodRange,
  normalizePomoConfig,
  focSecs,
  isCapExceeded,
  CAP_NOTICE_BODY,
  toDateKey,
} from "@/lib/gh/rules";
import { getDevStore, isDbConfigured, ensureDevProfile, getDevGroupForUser } from "@/lib/gh/devStore";
import { invalidateAllUserCaches } from "@/lib/gh/syncCache";

export const dynamic = "force-dynamic";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function buildWeekDays(daySecondsMap: Map<string, number>, currentDay: string, todaySeconds: number) {
  const { start } = getPeriodRange("w");
  const startMs = new Date(`${start}T00:00:00.000Z`).getTime();
  return DAY_LABELS.map((label, idx) => {
    const dateStr = new Date(startMs + idx * 86400000).toISOString().slice(0, 10);
    const secs = dateStr === currentDay ? todaySeconds : (daySecondsMap.get(dateStr) || 0);
    return {
      day: label,
      date: dateStr,
      hours: Number((secs / 3600).toFixed(2)),
    };
  });
}

export async function GET() {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const serverNow = new Date().toISOString();
  const currentDay = getStudyDay();
  const weekStart = getPeriodRange("w").start;

  let running: {
    id: string | number;
    subject: number;
    mode: "free" | "pomo";
    pomo: any;
    startedAt: string;
    elapsedSeconds: number;
  } | null = null;
  let todaySeconds = 0;
  let notices: any[] = [];
  const daySecondsMap = new Map<string, number>();

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();

      const runningRows = await sql`
        select id, subject, mode, pomo, started_at
        from gh_sessions
        where user_id = ${userId} and status = 'running'
        limit 1
      `;

      if (runningRows.length > 0) {
        const s = runningRows[0];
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
            values (${userId}, 'cap_exceeded', ${CAP_NOTICE_BODY})
          `;
          running = null;
        } else {
          running = {
            id: s.id,
            subject: Number(s.subject),
            mode: s.mode,
            pomo: s.pomo ?? null,
            startedAt: new Date(s.started_at).toISOString(),
            elapsedSeconds: Math.floor(elapsedSecs),
          };
        }
      }

      const savedWeekRows = await sql`
        select study_day, coalesce(sum(counted_seconds), 0) as total
        from gh_sessions
        where user_id = ${userId} and study_day >= ${weekStart} and status = 'saved'
        group by study_day
      `;
      for (const row of savedWeekRows) {
        const dateKey = toDateKey(row.study_day);
        if (dateKey) daySecondsMap.set(dateKey, Number(row.total || 0));
      }
      todaySeconds = daySecondsMap.get(currentDay) || 0;

      const noticeRows = await sql`
        select id, kind, body, created_at
        from gh_notices
        where user_id = ${userId} and seen = false
        order by id asc
      `;
      notices = noticeRows.map((n) => ({
        id: n.id,
        kind: n.kind,
        body: n.body,
        createdAt: new Date(n.created_at).toISOString(),
      }));

      const latestMsgRows = await sql`
        select coalesce(max(m.id), 0) as latest_id
        from gh_messages m
        join gh_group_members gm on gm.group_id = m.group_id
        where gm.user_id = ${userId}
      `;
      const latestChatMsgId = Number(latestMsgRows[0]?.latest_id || 0) || null;

      return jsonResponse({
        running,
        todaySeconds,
        notices,
        serverNow,
        weekDays: buildWeekDays(daySecondsMap, currentDay, todaySeconds),
        latestChatMsgId,
      });
    } catch (err) {
      console.warn("[api/gh/timer] GET DB fallback:", (err as Error).message);
    }
  }

  // Dev in-memory store fallback
  const store = getDevStore();
  const active = store.sessions.find((s) => s.userId === userId && s.status === "running");
  if (active) {
    const elapsedSecs = Math.max(0, (Date.now() - new Date(active.startedAt).getTime()) / 1000);
    if (isCapExceeded(elapsedSecs)) {
      active.status = "discarded";
      active.endedAt = new Date().toISOString();
    } else {
      running = {
        id: active.id,
        subject: active.subject,
        mode: active.mode,
        pomo: active.pomo,
        startedAt: active.startedAt,
        elapsedSeconds: Math.floor(elapsedSecs),
      };
    }
  }

  for (const s of store.sessions) {
    if (s.userId === userId && s.status === "saved" && s.studyDay >= weekStart) {
      daySecondsMap.set(s.studyDay, (daySecondsMap.get(s.studyDay) || 0) + s.countedSeconds);
    }
  }
  todaySeconds = daySecondsMap.get(currentDay) || 0;

  const devGrp = getDevGroupForUser(userId);
  let latestChatMsgId: number | null = null;
  if (devGrp) {
    for (const m of store.messages) {
      if (m.groupId === devGrp.id && (latestChatMsgId === null || m.id > latestChatMsgId)) {
        latestChatMsgId = m.id;
      }
    }
  }

  return jsonResponse({
    running,
    todaySeconds,
    notices,
    serverNow,
    weekDays: buildWeekDays(daySecondsMap, currentDay, todaySeconds),
    latestChatMsgId,
  });
}

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return errorResponse("Action ('start' or 'stop') is required.", 400);
  }
  invalidateAllUserCaches(userId);

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();

      const profileRows = await sql`
        select user_id from gh_profiles where user_id = ${userId}
      `;
      if (!profileRows.length) {
        return errorResponse("Profile required before using timer.", 403, { code: "no_profile" });
      }

      if (body.action === "start") {
        const { subject, mode, pomo } = body;
        if (!isValidSubject(subject)) {
          return errorResponse("Subject must be an integer between 0 and 11.", 400);
        }
        if (mode !== "free" && mode !== "pomo") {
          return errorResponse("Mode must be 'free' or 'pomo'.", 400);
        }

        const normalizedPomo = mode === "pomo" ? normalizePomoConfig(pomo) : null;

        const existingRunning = await sql`
          select id, started_at from gh_sessions
          where user_id = ${userId} and status = 'running'
          limit 1
        `;

        if (existingRunning.length > 0) {
          const s = existingRunning[0];
          const elapsed = (Date.now() - new Date(s.started_at).getTime()) / 1000;
          if (isCapExceeded(elapsed)) {
            await sql`
              update gh_sessions
              set status = 'discarded', ended_at = now()
              where id = ${s.id}
            `;
            await sql`
              insert into gh_notices (user_id, kind, body)
              values (${userId}, 'cap_exceeded', ${CAP_NOTICE_BODY})
            `;
          } else {
            return errorResponse("A session is already running.", 409, { code: "already_running" });
          }
        }

        const studyDay = getStudyDay();

        try {
          const insertRows = await sql`
            insert into gh_sessions (user_id, subject, mode, pomo, started_at, study_day, status)
            values (
              ${userId},
              ${subject},
              ${mode},
              ${normalizedPomo ? JSON.stringify(normalizedPomo) : null},
              now(),
              ${studyDay},
              'running'
            )
            returning id, subject, mode, pomo, started_at
          `;

          const created = insertRows[0];
          return jsonResponse(
            {
              running: {
                id: created.id,
                subject: Number(created.subject),
                mode: created.mode,
                pomo: created.pomo ?? null,
                startedAt: new Date(created.started_at).toISOString(),
              },
            },
            201
          );
        } catch {
          return errorResponse("A session is already running.", 409, { code: "already_running" });
        }
      }

      if (body.action === "stop") {
        const runningRows = await sql`
          select id, subject, mode, pomo, started_at, study_day
          from gh_sessions
          where user_id = ${userId} and status = 'running'
          limit 1
        `;

        if (!runningRows.length) {
          return errorResponse("No running timer found.", 409, { code: "not_running" });
        }

        const s = runningRows[0];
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
            values (${userId}, 'cap_exceeded', ${CAP_NOTICE_BODY})
          `;
          return jsonResponse({ discarded: true });
        }

        const countedSeconds = Math.floor(
          s.mode === "pomo" && s.pomo
            ? focSecs(elapsedSecs, s.pomo)
            : elapsedSecs
        );

        await sql`
          update gh_sessions
          set status = 'saved', ended_at = now(), counted_seconds = ${countedSeconds}
          where id = ${s.id}
        `;

        return jsonResponse({ saved: true, seconds: countedSeconds });
      }

      return errorResponse("Invalid action. Must be 'start' or 'stop'.", 400);
    } catch (err) {
      console.warn("[api/gh/timer] POST DB fallback:", (err as Error).message);
    }
  }

  // Dev in-memory store fallback
  ensureDevProfile(userId);
  const store = getDevStore();

  if (body.action === "start") {
    const { subject, mode, pomo } = body;
    if (!isValidSubject(subject)) {
      return errorResponse("Subject must be an integer between 0 and 11.", 400);
    }
    if (mode !== "free" && mode !== "pomo") {
      return errorResponse("Mode must be 'free' or 'pomo'.", 400);
    }

    const normalizedPomo = mode === "pomo" ? normalizePomoConfig(pomo) : null;
    const existing = store.sessions.find((s) => s.userId === userId && s.status === "running");
    if (existing) {
      const elapsed = (Date.now() - new Date(existing.startedAt).getTime()) / 1000;
      if (isCapExceeded(elapsed)) {
        existing.status = "discarded";
        existing.endedAt = new Date().toISOString();
      } else {
        return errorResponse("A session is already running.", 409, { code: "already_running" });
      }
    }

    const created = {
      id: store.nextSessionId++,
      userId,
      subject: Number(subject),
      mode: mode as "free" | "pomo",
      pomo: normalizedPomo,
      startedAt: new Date().toISOString(),
      endedAt: null,
      studyDay: getStudyDay(),
      status: "running" as const,
      countedSeconds: 0,
    };
    store.sessions.push(created);

    return jsonResponse(
      {
        running: {
          id: created.id,
          subject: created.subject,
          mode: created.mode,
          pomo: created.pomo,
          startedAt: created.startedAt,
        },
      },
      201
    );
  }

  if (body.action === "stop") {
    const active = store.sessions.find((s) => s.userId === userId && s.status === "running");
    if (!active) {
      return errorResponse("No running timer found.", 409, { code: "not_running" });
    }

    const elapsedSecs = Math.max(0, (Date.now() - new Date(active.startedAt).getTime()) / 1000);
    if (isCapExceeded(elapsedSecs)) {
      active.status = "discarded";
      active.endedAt = new Date().toISOString();
      return jsonResponse({ discarded: true });
    }

    const countedSeconds = Math.floor(
      active.mode === "pomo" && active.pomo
        ? focSecs(elapsedSecs, active.pomo)
        : elapsedSecs
    );
    active.status = "saved";
    active.endedAt = new Date().toISOString();
    active.countedSeconds = countedSeconds;

    return jsonResponse({ saved: true, seconds: countedSeconds });
  }

  return errorResponse("Invalid action. Must be 'start' or 'stop'.", 400);
}
