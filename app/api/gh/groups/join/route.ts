import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { MAX_GROUP_MEMBERS } from "@/lib/gh/rules";
import { fetchGroupDetails } from "@/lib/gh/groups";
import {
  getDevStore,
  isDbConfigured,
  syncDevProfileFromClerk,
  getDevGroupForUser,
} from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  const code = body?.code;
  if (!code || typeof code !== "string") {
    return errorResponse("Invite code is required.", 400);
  }
  const cleanCode = code.trim().toUpperCase();

  if (!isDbConfigured() && process.env.NODE_ENV === "production") {
    return errorResponse("Groups are unavailable because the profile database is not configured.", 503);
  }

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();

      const profileRows = await sql`
        select user_id from gh_profiles where user_id = ${userId}
      `;
      if (!profileRows.length) {
        return errorResponse("Profile required before joining a group.", 403, { code: "no_profile" });
      }

      const existingMemberRows = await sql`
        select group_id from gh_group_members where user_id = ${userId}
      `;
      if (existingMemberRows.length > 0) {
        return errorResponse("You are already in a group. Leave it first.", 409, { code: "already_in_group" });
      }

      const groupRows = await sql`
        select id, name, code, admin_id from gh_groups where code = ${cleanCode}
      `;
      if (!groupRows.length) {
        return errorResponse("No group matches that code. Check it and try again.", 404, { code: "bad_code" });
      }

      const groupId = groupRows[0].id;

      const countRows = await sql`
        select count(*) as member_count from gh_group_members where group_id = ${groupId}
      `;
      const memberCount = Number(countRows[0]?.member_count || 0);
      if (memberCount >= MAX_GROUP_MEMBERS) {
        return errorResponse("This group is full (maximum 25 members).", 409, { code: "group_full" });
      }

      try {
        await sql`
          insert into gh_group_members (user_id, group_id)
          values (${userId}, ${groupId})
        `;
      } catch {
        return errorResponse("Could not join group (already a member or group updated).", 409);
      }

      const groupDetails = await fetchGroupDetails(sql, groupId, userId);
      return jsonResponse({ group: groupDetails });
    } catch (err) {
      console.warn("[api/gh/groups/join] Database failure:", (err as Error).message);
      return errorResponse("Could not join group. Please try again.", 503);
    }
  }

  // Dev in-memory store fallback
  await syncDevProfileFromClerk(userId);
  if (getDevGroupForUser(userId)) {
    return errorResponse("You are already in a group. Leave it first.", 409, { code: "already_in_group" });
  }

  const store = getDevStore();
  for (const grp of store.groups.values()) {
    if (grp.code === cleanCode) {
      if (grp.members.length >= MAX_GROUP_MEMBERS) {
        return errorResponse("This group is full (maximum 25 members).", 409, { code: "group_full" });
      }
      grp.members.push({ userId, role: "member", joinedAt: new Date().toISOString() });
      return jsonResponse({ group: getDevGroupForUser(userId) });
    }
  }

  return errorResponse("No group matches that code. Check it and try again.", 404, { code: "bad_code" });
}
