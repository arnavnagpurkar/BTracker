import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { MAX_GROUP_MEMBERS } from "@/lib/gh/rules";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  await ensureSchema();
  const sql = db();

  // Find user's group and verify admin status
  const memberRows = await sql`
    select group_id from gh_group_members where user_id = ${userId}
  `;
  if (!memberRows.length) {
    return errorResponse("You are not in a group.", 403, { code: "not_in_group" });
  }

  const groupId = memberRows[0].group_id;
  const groupRows = await sql`
    select id, name, admin_id from gh_groups where id = ${groupId}
  `;
  if (!groupRows.length || groupRows[0].admin_id !== userId) {
    return errorResponse("Only the group admin can send invitations.", 403, { code: "not_admin" });
  }

  // Check group capacity
  const countRows = await sql`
    select count(*) as count from gh_group_members where group_id = ${groupId}
  `;
  const count = Number(countRows[0]?.count || 0);
  if (count >= MAX_GROUP_MEMBERS) {
    return errorResponse("Group is already at maximum capacity (25 members).", 409, { code: "group_full" });
  }

  const body = await req.json().catch(() => null);
  const targetUsername = body?.username;
  if (!targetUsername || typeof targetUsername !== "string") {
    return errorResponse("Username is required.", 400);
  }

  const cleanTarget = targetUsername.trim().toLowerCase();
  const targetProfileRows = await sql`
    select user_id, username from gh_profiles where username = ${cleanTarget}
  `;
  if (!targetProfileRows.length) {
    return errorResponse(`No user found with username @${cleanTarget}.`, 404, { code: "no_user" });
  }

  const targetUser = targetProfileRows[0];

  // Target cannot already be in a group
  const targetInGroup = await sql`
    select 1 from gh_group_members where user_id = ${targetUser.user_id}
  `;
  if (targetInGroup.length > 0) {
    return errorResponse(`@${cleanTarget} is already in a group, so they can't be invited.`, 409, {
      code: "already_in_group",
    });
  }

  // Target cannot already have an active pending invite for this group
  const existingInvite = await sql`
    select id, expires_at from gh_invites
    where group_id = ${groupId} and to_user = ${targetUser.username} and status = 'pending'
  `;
  if (existingInvite.length > 0) {
    const exp = new Date(existingInvite[0].expires_at).getTime();
    if (exp > Date.now()) {
      return errorResponse(`An invitation has already been sent to @${cleanTarget}.`, 409, {
        code: "already_invited",
      });
    }
  }

  // Get sender's username
  const senderProfile = await sql`
    select username from gh_profiles where user_id = ${userId}
  `;
  const fromUsername = senderProfile[0]?.username || "admin";

  const inviteRows = await sql`
    insert into gh_invites (group_id, from_user, to_user, status, created_at, expires_at)
    values (${groupId}, ${fromUsername}, ${targetUser.username}, 'pending', now(), now() + interval '7 days')
    returning id, group_id, from_user, to_user, status, created_at, expires_at
  `;

  const inv = inviteRows[0];
  return jsonResponse(
    {
      invite: {
        id: inv.id,
        groupId: inv.group_id,
        fromUser: inv.from_user,
        toUser: inv.to_user,
        status: inv.status,
        createdAt: new Date(inv.created_at).toISOString(),
        expiresAt: new Date(inv.expires_at).toISOString(),
      },
    },
    201
  );
}
