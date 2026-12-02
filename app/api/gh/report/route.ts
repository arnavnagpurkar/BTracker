import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { validateReportReason } from "@/lib/gh/chat";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  await ensureSchema();
  const sql = db();

  const body = await req.json().catch(() => null);
  if (!body) return errorResponse("Invalid JSON payload.", 400);

  const rv = validateReportReason(body.reason);
  if (!rv.valid || !rv.clean) {
    return errorResponse(rv.error || "Reason is required.", 400);
  }

  const targetUser =
    typeof body.username === "string" && body.username.trim()
      ? body.username.trim().toLowerCase()
      : null;

  const messageId =
    body.messageId !== undefined && body.messageId !== null
      ? Number(body.messageId) || null
      : null;

  await sql`
    insert into gh_reports (reporter, target_user, message_id, reason)
    values (${userId}, ${targetUser}, ${messageId}, ${rv.clean})
  `;

  return jsonResponse({ ok: true });
}
