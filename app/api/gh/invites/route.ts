import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, requireAuthUser } from "@/lib/gh/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  await ensureSchema();
  const sql = db();

  const profileRows = await sql`
    select username from gh_profiles where user_id = ${userId}
  `;
  if (!profileRows.length) {
    return jsonResponse({ invites: [] });
  }

  const currentUsername = profileRows[0].username;

  // Invitations expire after 7 days: treat expires_at < now() as expired when read
  const rows = await sql`
    select i.id, g.name as group_name, i.from_user, i.expires_at
    from gh_invites i
    join gh_groups g on i.group_id = g.id
    where i.to_user = ${currentUsername}
      and i.status = 'pending'
      and i.expires_at > now()
    order by i.created_at desc
  `;

  const invites = rows.map((r: any) => ({
    id: r.id,
    groupName: r.group_name,
    fromUsername: r.from_user,
    expiresAt: new Date(r.expires_at).toISOString(),
  }));

  return jsonResponse({ invites });
}
