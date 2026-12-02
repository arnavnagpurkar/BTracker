import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { getStudyDay } from "@/lib/gh/rules";
import { getDevStore, isDbConfigured } from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const studyDay = getStudyDay();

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
      console.warn("[api/gh/questions] GET warning:", (err as Error).message);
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

  let targetN = 0;
  if (typeof body?.n === "number" && body.n >= 0) {
    targetN = Math.floor(body.n);
  } else if (typeof body?.delta === "number") {
    targetN = Math.max(0, Math.floor(body.current || 0) + Math.floor(body.delta));
  } else {
    return errorResponse("Invalid question payload. Provide 'n' or 'delta'.", 400);
  }

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();
      const rows = await sql`
        insert into gh_questions (user_id, study_day, n)
        values (${userId}, ${studyDay}, ${targetN})
        on conflict (user_id, study_day)
        do update set n = ${targetN}, updated_at = now()
        returning n
      `;
      return jsonResponse({ n: Number(rows[0]?.n ?? targetN), studyDay });
    } catch (err) {
      console.warn("[api/gh/questions] POST warning:", (err as Error).message);
    }
  }

  const store = getDevStore();
  store.questions.set(`${userId}:${studyDay}`, targetN);
  return jsonResponse({ n: targetN, studyDay });
}
