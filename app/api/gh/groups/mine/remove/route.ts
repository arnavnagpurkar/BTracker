import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  await ensureSchema();
  const sql = db();

  const memberRows = await sql`
    select group_id from gh_group_members where user_id = ${userId}
  `;
  if (!memberRows.length) {
    return errorResponse("You are not in a group.", 403, { code: "not_in_group" });
  }

  const groupId = memberRows[0].group_id;
  const groupRows = await sql`
    select id, admin_id from gh_groups where id = ${groupId}
  `;
  if (!groupRows.length || groupRows[0].admin_id !== userId) {
    return errorResponse("Only the group admin can remove members.", 403, { code: "not_admin" });
  }

  const body = await req.json().catch(() => null);
  const targetUsername = body?.username;
  if (!targetUsername || typeof targetUsername !== "string") {
    return errorResponse("Username is required.", 400);
  }

  const clean = targetUsername.trim().toLowerCase();
  const targetProfileRows = await sql`
    select user_id from gh_profiles where username = ${clean}
  `;
  if (!targetProfileRows.length) {
    return errorResponse("User not found.", 404, { code: "no_user" });
  }

  const targetUserId = targetProfileRows[0].user_id;
  if (targetUserId === userId) {
    return errorResponse("Admins cannot remove themselves. Use leave instead.", 400);
  }

  const inGroup = await sql`
    select 1 from gh_group_members
    where user_id = ${targetUserId} and group_id = ${groupId}
  `;
  if (!inGroup.length) {
    return errorResponse("User is not in this group.", 404, { code: "not_a_member" });
  }

  await sql`
    delete from gh_group_members
    where user_id = ${targetUserId} and group_id = ${groupId}
  `;

  return jsonResponse({ ok: true });
}
