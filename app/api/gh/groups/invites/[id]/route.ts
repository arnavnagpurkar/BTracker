import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const { id } = await params;
  if (!id) return errorResponse("Invite ID is required.", 400);

  await ensureSchema();
  const sql = db();

  const inviteRows = await sql`
    select id, group_id from gh_invites where id = ${id}
  `;
  if (!inviteRows.length) {
    return errorResponse("Invitation not found.", 404);
  }

  const groupId = inviteRows[0].group_id;
  const groupRows = await sql`
    select id, admin_id from gh_groups where id = ${groupId}
  `;
  if (!groupRows.length || groupRows[0].admin_id !== userId) {
    return errorResponse("Only the group admin can cancel this invitation.", 403, { code: "not_admin" });
  }

  await sql`
    update gh_invites set status = 'cancelled' where id = ${id}
  `;

  return jsonResponse({ ok: true });
}
