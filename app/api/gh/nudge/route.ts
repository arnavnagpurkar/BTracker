import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { isUserStudying } from "@/lib/gh/chat";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  await ensureSchema();
  const sql = db();

  // 1. Caller must be in a group
  const memberRows = await sql`
    select group_id from gh_group_members where user_id = ${userId}
  `;
  if (!memberRows.length) {
    return errorResponse("You are not in a study group.", 403, { code: "not_in_group" });
  }
  const groupId = memberRows[0].group_id;

  const body = await req.json().catch(() => null);
  const targetUsername = body?.username;
  if (!targetUsername || typeof targetUsername !== "string") {
    return errorResponse("Username is required.", 400);
  }

  const clean = targetUsername.trim().toLowerCase();
  const profileRows = await sql`
    select user_id from gh_profiles where username = ${clean}
  `;
  if (!profileRows.length) {
    return errorResponse("User not found.", 404, { code: "no_user" });
  }

  const targetUserId = profileRows[0].user_id;
  if (targetUserId === userId) {
    return errorResponse("You cannot nudge yourself.", 400);
  }

  // 2. Target must be in the same group
  const targetInGroup = await sql`
    select 1 from gh_group_members
    where user_id = ${targetUserId} and group_id = ${groupId}
  `;
  if (!targetInGroup.length) {
    return errorResponse("User is not in your group.", 403, { code: "not_in_group" });
  }

  // 3. Target must be idle (not studying)
  if (await isUserStudying(sql, targetUserId)) {
    return errorResponse("Cannot nudge someone who is already studying.", 409, {
      code: "target_not_idle",
    });
  }

  // 4. Rate limit: at most one nudge per pair every 10 minutes
  const recentNudge = await sql`
    select id from gh_nudges
    where from_user = ${userId}
      and to_user = ${targetUserId}
      and created_at > now() - interval '10 minutes'
    limit 1
  `;
  if (recentNudge.length > 0) {
    return errorResponse("You can only nudge this member once every 10 minutes.", 429, {
      code: "rate_limited",
    });
  }

  // 5. Insert nudge
  await sql`
    insert into gh_nudges (from_user, to_user)
    values (${userId}, ${targetUserId})
  `;

  return jsonResponse({ ok: true });
}
