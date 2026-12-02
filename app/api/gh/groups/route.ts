import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { validateGroupName } from "@/lib/gh/rules";
import { generateUniqueGroupCode, fetchGroupDetails } from "@/lib/gh/groups";
import {
  getDevStore,
  isDbConfigured,
  syncDevProfileFromClerk,
  generateDevGroupCode,
  getDevGroupForUser,
} from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  const name = body?.name;

  const nv = validateGroupName(name);
  if (!nv.valid) {
    return errorResponse(nv.error || "Invalid group name.", 400, { code: "invalid_name" });
  }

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
        return errorResponse("Profile required before creating a group.", 403, { code: "no_profile" });
      }

      const memberRows = await sql`
        select group_id from gh_group_members where user_id = ${userId}
      `;
      if (memberRows.length > 0) {
        return errorResponse("You are already in a group. Leave it first.", 409, { code: "already_in_group" });
      }

      const code = await generateUniqueGroupCode(sql);
      const groupRows = await sql`
        with created_group as (
          insert into gh_groups (name, code, admin_id)
          values (${name.trim()}, ${code}, ${userId})
          returning id
        )
        insert into gh_group_members (group_id, user_id)
        select id, ${userId} from created_group
        returning group_id
      `;
      const groupId = groupRows[0].group_id;

      const group = await fetchGroupDetails(sql, groupId, userId);
      return jsonResponse({ group }, 201);
    } catch (err) {
      console.warn("[api/gh/groups] POST database failure:", (err as Error).message);
      return errorResponse("Could not create group. Please try again.", 503);
    }
  }

  // Dev in-memory store fallback
  await syncDevProfileFromClerk(userId);
  if (getDevGroupForUser(userId)) {
    return errorResponse("You are already in a group. Leave it first.", 409, { code: "already_in_group" });
  }

  const store = getDevStore();
  const groupId = store.nextGroupId++;
  const code = generateDevGroupCode();
  const now = new Date().toISOString();

  store.groups.set(groupId, {
    id: groupId,
    name: name.trim(),
    code,
    adminId: userId,
    createdAt: now,
    members: [{ userId, role: "admin", joinedAt: now }],
  });

  return jsonResponse({ group: getDevGroupForUser(userId) }, 201);
}
