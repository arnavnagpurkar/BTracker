import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.ids)) {
    return errorResponse("Payload must contain an 'ids' array.", 400);
  }

  const ids = body.ids
    .map((id: any) => (typeof id === "number" || typeof id === "string" ? String(id) : null))
    .filter(Boolean);

  if (ids.length === 0) {
    return jsonResponse({ ok: true });
  }

  await ensureSchema();
  const sql = db();

  // Mark notices seen for this user
  await sql`
    update gh_notices
    set seen = true
    where user_id = ${userId} and id = any(${ids})
  `;

  return jsonResponse({ ok: true });
}
