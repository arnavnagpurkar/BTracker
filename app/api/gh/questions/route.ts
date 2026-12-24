import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { getStudyDay, reconcileBTrackerQuestionCount } from "@/lib/gh/rules";
import { getDevStore, isDbConfigured } from "@/lib/gh/devStore";
import { invalidateSyncOverviewCache } from "@/lib/gh/syncCache";

export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const studyDay = getStudyDay();

  if (!isDbConfigured() && process.env.NODE_ENV === "production") {
    return errorResponse("Questions are unavailable because the profile database is not configured.", 503);
  }

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();
      const rows = await sql`
        select n from gh_questions
        where user_id = ${userId} and study_day = ${studyDay}
      `;
      if (rows.length > 0) {
        return jsonResponse({ n: Number(rows[0].n), studyDay });
      }
      return jsonResponse({ n: 0, studyDay });
    } catch (err) {
      console.warn("[api/gh/questions] GET database failure:", (err as Error).message);
      return errorResponse("Could not load question count. Please try again.", 503);
    }
  }

  const store = getDevStore();
  const n = store.questions.get(`${userId}:${studyDay}`) ?? 0;
  return jsonResponse({ n, studyDay });
}

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  const studyDay = getStudyDay();
  invalidateSyncOverviewCache(userId);

  const hasCount =
    typeof body?.n === "number" &&
    Number.isSafeInteger(body.n) &&
    body.n >= 0 &&
    body.n <= 9999;
  const hasDelta =
    typeof body?.delta === "number" &&
    Number.isSafeInteger(body.delta) &&
    Math.abs(body.delta) <= 9999;
  const hasBTrackerVersion =
    typeof body?.btrackerVersion === "number" &&
    Number.isSafeInteger(body.btrackerVersion) &&
    body.btrackerVersion >= 0;
  const btrackerCountSync = body?.btrackerCountSync === true;
  const mergeMax = body?.mergeMax === true;
  if (
    (!hasCount && !hasDelta) ||
    (mergeMax && !hasCount) ||
    (btrackerCountSync && (!hasCount || !hasBTrackerVersion))
  ) {
    return errorResponse("Invalid question payload. Provide a count or delta between 0 and 9999.", 400);
  }

  if (!isDbConfigured() && process.env.NODE_ENV === "production") {
    return errorResponse("Questions are unavailable because the profile database is not configured.", 503);
  }

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();
      const rows = btrackerCountSync
        ? await sql`
            insert into gh_questions (user_id, study_day, n, btracker_n, btracker_version)
            values (${userId}, ${studyDay}, ${body.n}, ${body.n}, ${body.btrackerVersion})
            on conflict (user_id, study_day)
            do update set
              n = case
                when gh_questions.btracker_version is null then greatest(gh_questions.n, excluded.n)
                when excluded.btracker_version > gh_questions.btracker_version
                  then least(9999, greatest(0, gh_questions.n + excluded.btracker_n - gh_questions.btracker_n))
                else gh_questions.n
              end,
              btracker_n = case
                when gh_questions.btracker_version is null or excluded.btracker_version > gh_questions.btracker_version
                  then excluded.btracker_n
                else gh_questions.btracker_n
              end,
              btracker_version = case
                when gh_questions.btracker_version is null or excluded.btracker_version > gh_questions.btracker_version
                  then excluded.btracker_version
                else gh_questions.btracker_version
              end
            returning n
          `
        : hasCount && mergeMax
        ? await sql`
            insert into gh_questions (user_id, study_day, n)
            values (${userId}, ${studyDay}, ${body.n})
            on conflict (user_id, study_day)
            do update set n = greatest(gh_questions.n, excluded.n)
            returning n
          `
        : hasCount
        ? await sql`
            insert into gh_questions (user_id, study_day, n)
            values (${userId}, ${studyDay}, ${body.n})
            on conflict (user_id, study_day)
            do update set n = excluded.n
            returning n
          `
        : await sql`
            insert into gh_questions (user_id, study_day, n)
            values (${userId}, ${studyDay}, least(9999, greatest(0, ${body.delta})))
            on conflict (user_id, study_day)
            do update set n = least(9999, greatest(0, gh_questions.n + ${body.delta}))
            returning n
          `;
      if (!rows.length) {
        return errorResponse("Could not save question count. Please try again.", 503);
      }
      return jsonResponse({ n: Number(rows[0].n), studyDay });
    } catch (err) {
      console.warn("[api/gh/questions] POST database failure:", (err as Error).message);
      return errorResponse("Could not save question count. Please try again.", 503);
    }
  }

  const store = getDevStore();
  const currentN = store.questions.get(`${userId}:${studyDay}`) ?? 0;
  const questionSources = store.questionSources ?? (store.questionSources = new Map());
  const sourceKey = `${userId}:${studyDay}`;
  const previousSource = questionSources.get(sourceKey);
  const sourceState = btrackerCountSync
    ? reconcileBTrackerQuestionCount(
        currentN,
        previousSource?.btrackerCount ?? null,
        previousSource?.btrackerVersion ?? null,
        body.n,
        body.btrackerVersion,
      )
    : null;
  const targetN = sourceState
    ? sourceState.count
    : hasCount && mergeMax
    ? Math.max(currentN, body.n)
    : hasCount
    ? body.n
    : Math.min(9999, Math.max(0, currentN + body.delta));
  store.questions.set(`${userId}:${studyDay}`, targetN);
  if (sourceState) {
    questionSources.set(sourceKey, {
      btrackerCount: sourceState.btrackerCount,
      btrackerVersion: sourceState.btrackerVersion,
    });
  }
  return jsonResponse({ n: targetN, studyDay });
}
