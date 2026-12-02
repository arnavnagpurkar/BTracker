import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import {
  isUserStudying,
  validateMessageBody,
  groupReactions,
  MAX_MESSAGES_PER_GROUP,
} from "@/lib/gh/chat";
import {
  getDevStore,
  isDbConfigured,
  ensureDevProfile,
  getDevGroupForUser,
} from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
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
        return errorResponse("You are not in a study group.", 403, { code: "not_in_group" });
      }
      const groupId = memberRows[0].group_id;

      if (await isUserStudying(sql, userId)) {
        return errorResponse("Chat can't open while you're studying. Stop the timer first.", 409, {
          code: "studying",
        });
      }

      const afterParam = req.nextUrl.searchParams.get("after");
      const afterId = afterParam ? Number(afterParam) : null;

      let messageRows: any[];
      if (afterId && !isNaN(afterId)) {
        messageRows = await sql`
          select m.id, m.body, m.created_at, m.user_id, p.username, p.display_name, p.avatar_hue
          from gh_messages m
          join gh_profiles p on m.user_id = p.user_id
          where m.group_id = ${groupId} and m.id > ${afterId}
          order by m.id asc
          limit ${MAX_MESSAGES_PER_GROUP}
        `;
      } else {
        const descRows = await sql`
          select m.id, m.body, m.created_at, m.user_id, p.username, p.display_name, p.avatar_hue
          from gh_messages m
          join gh_profiles p on m.user_id = p.user_id
          where m.group_id = ${groupId}
          order by m.id desc
          limit ${MAX_MESSAGES_PER_GROUP}
        `;
        messageRows = descRows.reverse();
      }

      const messageIds = messageRows.map((r: any) => r.id);
      const reactionsByMsg = new Map<string, Array<{ emoji: string; user_id: string }>>();

      if (messageIds.length > 0) {
        const reactionRows = await sql`
          select message_id, emoji, user_id
          from gh_reactions
          where message_id = any(${messageIds})
        `;
        for (const r of reactionRows) {
          const mid = String(r.message_id);
          if (!reactionsByMsg.has(mid)) reactionsByMsg.set(mid, []);
          reactionsByMsg.get(mid)!.push({ emoji: r.emoji, user_id: r.user_id });
        }
      }

      const messages = messageRows.map((m: any) => {
        const mid = String(m.id);
        const rawReactions = reactionsByMsg.get(mid) || [];
        return {
          id: m.id,
          username: m.username,
          displayName: m.display_name,
          avatarHue: Number(m.avatar_hue),
          body: m.body,
          createdAt: new Date(m.created_at).toISOString(),
          reactions: groupReactions(rawReactions, userId),
        };
      });

      return jsonResponse({ messages });
    } catch (err) {
      console.warn("[api/gh/chat] GET DB fallback:", (err as Error).message);
    }
  }

  // Dev in-memory store fallback
  const grp = getDevGroupForUser(userId);
  if (!grp) {
    return errorResponse("You are not in a study group.", 403, { code: "not_in_group" });
  }
  const store = getDevStore();
  if (store.sessions.some((s) => s.userId === userId && s.status === "running")) {
    return errorResponse("Chat can't open while you're studying. Stop the timer first.", 409, {
      code: "studying",
    });
  }

  const msgs = store.messages
    .filter((m) => m.groupId === grp.id)
    .slice(-MAX_MESSAGES_PER_GROUP)
    .map((m) => {
      const prof = ensureDevProfile(m.userId);
      return {
        id: m.id,
        username: prof.username,
        displayName: prof.displayName,
        avatarHue: prof.avatarHue,
        body: m.body,
        createdAt: m.createdAt,
        reactions: groupReactions(
          m.reactions.map((r) => ({ emoji: r.emoji, user_id: r.userId })),
          userId
        ),
      };
    });

  return jsonResponse({ messages: msgs });
}

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  const mv = validateMessageBody(body?.body);
  if (!mv.valid || !mv.clean) {
    return errorResponse(mv.error || "Invalid message body.", 400);
  }

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const sql = db();

      const memberRows = await sql`
        select group_id from gh_group_members where user_id = ${userId}
      `;
      if (!memberRows.length) {
        return errorResponse("You are not in a study group.", 403, { code: "not_in_group" });
      }
      const groupId = memberRows[0].group_id;

      if (await isUserStudying(sql, userId)) {
        return errorResponse("Chat can't open while you're studying. Stop the timer first.", 409, {
          code: "studying",
        });
      }

      const insertRows = await sql`
        insert into gh_messages (group_id, user_id, body)
        values (${groupId}, ${userId}, ${mv.clean})
        returning id, group_id, user_id, body, created_at
      `;
      const inserted = insertRows[0];

      await sql`
        delete from gh_messages
        where group_id = ${groupId}
          and id not in (
            select id from gh_messages
            where group_id = ${groupId}
            order by id desc
            limit ${MAX_MESSAGES_PER_GROUP}
          )
      `;

      const profileRows = await sql`
        select username, display_name, avatar_hue from gh_profiles where user_id = ${userId}
      `;
      const profile = profileRows[0] || { username: "user", display_name: "User", avatar_hue: 35 };

      return jsonResponse(
        {
          message: {
            id: inserted.id,
            username: profile.username,
            displayName: profile.display_name,
            avatarHue: Number(profile.avatar_hue),
            body: inserted.body,
            createdAt: new Date(inserted.created_at).toISOString(),
            reactions: [],
          },
        },
        201
      );
    } catch (err) {
      console.warn("[api/gh/chat] POST DB fallback:", (err as Error).message);
    }
  }

  // Dev in-memory store fallback
  const grp = getDevGroupForUser(userId);
  if (!grp) {
    return errorResponse("You are not in a study group.", 403, { code: "not_in_group" });
  }
  const store = getDevStore();
  if (store.sessions.some((s) => s.userId === userId && s.status === "running")) {
    return errorResponse("Chat can't open while you're studying. Stop the timer first.", 409, {
      code: "studying",
    });
  }

  const msg = {
    id: store.nextMessageId++,
    groupId: grp.id,
    userId,
    body: mv.clean,
    createdAt: new Date().toISOString(),
    reactions: [],
  };
  store.messages.push(msg);
  const prof = ensureDevProfile(userId);

  return jsonResponse(
    {
      message: {
        id: msg.id,
        username: prof.username,
        displayName: prof.displayName,
        avatarHue: prof.avatarHue,
        body: msg.body,
        createdAt: msg.createdAt,
        reactions: [],
      },
    },
    201
  );
}
