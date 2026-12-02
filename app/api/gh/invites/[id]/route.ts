import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { MAX_GROUP_MEMBERS, isInviteExpired } from "@/lib/gh/rules";
import { fetchGroupDetails } from "@/lib/gh/groups";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const { id } = await params;
  if (!id) return errorResponse("Invite ID is required.", 400);

  await ensureSchema();
  const sql = db();

  const profileRows = await sql`
    select username from gh_profiles where user_id = ${userId}
  `;
  if (!profileRows.length) {
    return errorResponse("Profile required before responding to invites.", 403, { code: "no_profile" });
  }

  const currentUsername = profileRows[0].username;

  const inviteRows = await sql`
    select id, group_id, to_user, status, expires_at
    from gh_invites
    where id = ${id}
  `;
  if (!inviteRows.length) {
    return errorResponse("Invitation not found.", 404);
  }

  const invite = inviteRows[0];
  if (invite.to_user !== currentUsername) {
    return errorResponse("This invitation is not for you.", 403);
  }

  if (invite.status !== "pending" || isInviteExpired(invite.expires_at)) {
    return errorResponse("This invitation has expired or is no longer valid.", 409, { code: "expired" });
  }

  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (action !== "accept" && action !== "decline") {
    return errorResponse("Action must be 'accept' or 'decline'.", 400);
  }

  if (action === "decline") {
    await sql`
      update gh_invites set status = 'declined' where id = ${id}
    `;
    return jsonResponse({ ok: true });
  }

  // action === 'accept'
  // 1. One group per person
  const memberRows = await sql`
    select group_id from gh_group_members where user_id = ${userId}
  `;
  if (memberRows.length > 0) {
    return errorResponse("You are already in a group. Leave it first.", 409, { code: "already_in_group" });
  }

  // 2. Capacity check (max 25 members)
  const countRows = await sql`
    select count(*) as count from gh_group_members where group_id = ${invite.group_id}
  `;
  const count = Number(countRows[0]?.count || 0);
  if (count >= MAX_GROUP_MEMBERS) {
    return errorResponse("This group is full (maximum 25 members).", 409, { code: "group_full" });
  }

  try {
    await sql`
      insert into gh_group_members (user_id, group_id)
      values (${userId}, ${invite.group_id})
    `;
  } catch {
    return errorResponse("Could not join group (already a member or group updated).", 409);
  }

  await sql`
    update gh_invites set status = 'accepted' where id = ${id}
  `;

  const groupDetails = await fetchGroupDetails(sql, invite.group_id, userId);
  return jsonResponse({ group: groupDetails });
}
