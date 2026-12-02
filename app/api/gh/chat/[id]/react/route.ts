import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import { isUserStudying, validateReactionEmoji, groupReactions } from "@/lib/gh/chat";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const { id: messageId } = await params;
  if (!messageId) return errorResponse("Message ID is required.", 400);

  await ensureSchema();
  const sql = db();

  // 1. Check membership
  const memberRows = await sql`
    select group_id from gh_group_members where user_id = ${userId}
  `;
  if (!memberRows.length) {
    return errorResponse("You are not in a study group.", 403, { code: "not_in_group" });
  }
  const groupId = memberRows[0].group_id;

  // 2. Server-side studying check
  if (await isUserStudying(sql, userId)) {
    return errorResponse("Chat can't open while you're studying. Stop the timer first.", 409, {
      code: "studying",
    });
  }

  // 3. Verify message belongs to group
  const msgRows = await sql`
    select id, group_id from gh_messages where id = ${messageId}
  `;
  if (!msgRows.length || msgRows[0].group_id !== groupId) {
    return errorResponse("Message not found.", 404);
  }

  const body = await req.json().catch(() => null);
  const ev = validateReactionEmoji(body?.emoji);
  if (!ev.valid || !ev.clean) {
    return errorResponse(ev.error || "Invalid emoji.", 400);
  }
  const cleanEmoji = ev.clean;

  // 4. Toggle reaction: if exists, delete; else insert
  const existingReaction = await sql`
    select 1 from gh_reactions
    where message_id = ${messageId} and user_id = ${userId} and emoji = ${cleanEmoji}
  `;

  if (existingReaction.length > 0) {
    await sql`
      delete from gh_reactions
      where message_id = ${messageId} and user_id = ${userId} and emoji = ${cleanEmoji}
    `;
  } else {
    await sql`
      insert into gh_reactions (message_id, user_id, emoji)
      values (${messageId}, ${userId}, ${cleanEmoji})
      on conflict (message_id, user_id, emoji) do nothing
    `;
  }

  // 5. Return updated reactions
  const allReactions = await sql`
    select message_id, emoji, user_id
    from gh_reactions
    where message_id = ${messageId}
  `;

  const reactions = groupReactions(allReactions, userId);
  return jsonResponse({ reactions });
}
