import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { getDevStore, isDbConfigured } from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function POST() {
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
        return errorResponse("You are not in a group.", 400, { code: "not_in_group" });
      }

      const groupId = memberRows[0].group_id;
      const groupRows = await sql`
        select id, admin_id from gh_groups where id = ${groupId}
      `;
      if (!groupRows.length) {
        await sql`delete from gh_group_members where user_id = ${userId}`;
        return jsonResponse({ ok: true });
      }

      const group = groupRows[0];
      const isAdmin = group.admin_id === userId;

      if (isAdmin) {
        const otherMembers = await sql`
          select user_id from gh_group_members
          where group_id = ${groupId} and user_id != ${userId}
          order by joined_at asc
          limit 1
        `;

        if (otherMembers.length > 0) {
          const nextAdminId = otherMembers[0].user_id;
          await sql`
            update gh_groups set admin_id = ${nextAdminId} where id = ${groupId}
          `;
          await sql`
            delete from gh_group_members where user_id = ${userId} and group_id = ${groupId}
          `;
        } else {
          await sql`delete from gh_groups where id = ${groupId}`;
        }
      } else {
        await sql`
          delete from gh_group_members where user_id = ${userId} and group_id = ${groupId}
        `;
      }

      return jsonResponse({ ok: true });
    } catch (err) {
      console.warn("[api/gh/groups/leave] DB fallback:", (err as Error).message);
    }
  }

  // Dev in-memory store fallback
  const store = getDevStore();
  for (const [id, grp] of store.groups.entries()) {
    const idx = grp.members.findIndex((m) => m.userId === userId);
    if (idx !== -1) {
      grp.members.splice(idx, 1);
      if (grp.members.length === 0) {
        store.groups.delete(id);
      } else if (grp.adminId === userId) {
        grp.members[0].role = "admin";
        grp.adminId = grp.members[0].userId;
      }
      return jsonResponse({ ok: true });
    }
  }

  return errorResponse("You are not in a group.", 400, { code: "not_in_group" });
}
