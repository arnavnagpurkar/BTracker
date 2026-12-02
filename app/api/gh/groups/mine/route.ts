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

export async function GET() {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();

      const memberRows = await sql`
        select group_id from gh_group_members where user_id = ${userId}
      `;
      if (!memberRows.length) {
        return jsonResponse({ group: null });
      }

      const groupId = memberRows[0].group_id;
      const group = await fetchGroupDetails(sql, groupId, userId);
      return jsonResponse({ group });
    } catch (err) {
      console.warn("[api/gh/groups/mine] GET DB fallback:", (err as Error).message);
    }
  }

  await syncDevProfileFromClerk(userId);
  return jsonResponse({ group: getDevGroupForUser(userId) });
}

export async function PATCH(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  if (!body) return errorResponse("Invalid JSON payload.", 400);

  if (isDbConfigured()) {
    try {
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
        select id, name, code, admin_id from gh_groups where id = ${groupId}
      `;
      if (!groupRows.length) {
        return errorResponse("Group not found.", 404);
      }

      const group = groupRows[0];
      if (group.admin_id !== userId) {
        return errorResponse("Only the group admin can update group settings.", 403, { code: "not_admin" });
      }

      let newName = group.name;
      let newCode = group.code;

      if (body.name !== undefined) {
        const nv = validateGroupName(body.name);
        if (!nv.valid) return errorResponse(nv.error || "Invalid group name.", 400);
        newName = body.name.trim();
      }

      if (body.regenerateCode === true) {
        newCode = await generateUniqueGroupCode(sql);
      }

      await sql`
        update gh_groups
        set name = ${newName}, code = ${newCode}
        where id = ${groupId}
      `;

      const updatedDetails = await fetchGroupDetails(sql, groupId, userId);
      return jsonResponse({ group: updatedDetails });
    } catch (err) {
      console.warn("[api/gh/groups/mine] PATCH DB fallback:", (err as Error).message);
    }
  }

  const store = getDevStore();
  for (const grp of store.groups.values()) {
    if (grp.members.some((m) => m.userId === userId)) {
      if (grp.adminId !== userId) {
        return errorResponse("Only the group admin can update group settings.", 403, { code: "not_admin" });
      }
      if (body.name !== undefined) {
        const nv = validateGroupName(body.name);
        if (!nv.valid) return errorResponse(nv.error || "Invalid group name.", 400);
        grp.name = body.name.trim();
      }
      if (body.regenerateCode === true) {
        grp.code = generateDevGroupCode();
      }
      return jsonResponse({ group: getDevGroupForUser(userId) });
    }
  }
  return errorResponse("You are not in a group.", 403, { code: "not_in_group" });
}

export async function DELETE() {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  if (isDbConfigured()) {
    try {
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
      if (!groupRows.length) {
        return errorResponse("Group not found.", 404);
      }

      if (groupRows[0].admin_id !== userId) {
        return errorResponse("Only the group admin can delete the group.", 403, { code: "not_admin" });
      }

      await sql`
        delete from gh_groups where id = ${groupId}
      `;

      return jsonResponse({ ok: true });
    } catch (err) {
      console.warn("[api/gh/groups/mine] DELETE DB fallback:", (err as Error).message);
    }
  }

  const store = getDevStore();
  for (const [id, grp] of store.groups.entries()) {
    if (grp.members.some((m) => m.userId === userId)) {
      if (grp.adminId !== userId) {
        return errorResponse("Only the group admin can delete the group.", 403, { code: "not_admin" });
      }
      store.groups.delete(id);
      return jsonResponse({ ok: true });
    }
  }
  return errorResponse("You are not in a group.", 403, { code: "not_in_group" });
}
