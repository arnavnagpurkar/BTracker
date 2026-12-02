export const MAX_MESSAGE_LENGTH = 500;
export const MAX_MESSAGES_PER_GROUP = 200;
export const NUDGE_COOLDOWN_SECONDS = 600; // 10 minutes
export const CAP_SECONDS = 18000;
export const CAP_NOTICE_BODY =
  "Your last session ran past 5 hours, so it was removed and none of it was counted.";

export function validateMessageBody(body: unknown): { valid: boolean; error?: string; clean?: string } {
  if (typeof body !== "string") {
    return { valid: false, error: "Message body must be a string." };
  }
  const clean = body.trim();
  if (clean.length < 1) {
    return { valid: false, error: "Message cannot be empty." };
  }
  if (clean.length > MAX_MESSAGE_LENGTH) {
    return { valid: false, error: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.` };
  }
  return { valid: true, clean };
}

export function validateReactionEmoji(emoji: unknown): { valid: boolean; error?: string; clean?: string } {
  if (typeof emoji !== "string") {
    return { valid: false, error: "Emoji must be a string." };
  }
  const clean = emoji.trim();
  if (clean.length < 1 || clean.length > 8) {
    return { valid: false, error: "Invalid emoji." };
  }
  return { valid: true, clean };
}

export function validateReportReason(reason: unknown): { valid: boolean; error?: string; clean?: string } {
  if (typeof reason !== "string") {
    return { valid: false, error: "Reason must be a string." };
  }
  const clean = reason.trim();
  if (clean.length < 1 || clean.length > 500) {
    return { valid: false, error: "Reason must be between 1 and 500 characters." };
  }
  return { valid: true, clean };
}

/**
 * Checks if a user is actively studying.
 * If an active session is found over the 5-hour cap, it is automatically discarded.
 */
export async function isUserStudying(sql: any, userId: string): Promise<boolean> {
  const rows = await sql`
    select id, started_at
    from gh_sessions
    where user_id = ${userId} and status = 'running'
    limit 1
  `;
  if (!rows.length) return false;

  const s = rows[0];
  const elapsed = Math.max(0, (Date.now() - new Date(s.started_at).getTime()) / 1000);
  if (elapsed >= CAP_SECONDS) {
    await sql`
      update gh_sessions set status = 'discarded', ended_at = now() where id = ${s.id}
    `;
    await sql`
      insert into gh_notices (user_id, kind, body)
      values (${userId}, 'cap_exceeded', ${CAP_NOTICE_BODY})
    `;
    return false;
  }
  return true;
}

export interface FormattedReaction {
  emoji: string;
  count: number;
  reacted: boolean;
}

export function groupReactions(
  rawReactions: Array<{ emoji?: string; user_id?: string; [key: string]: any }>,
  currentUserId: string
): FormattedReaction[] {
  const map = new Map<string, { count: number; reacted: boolean }>();
  for (const r of rawReactions) {
    if (!r.emoji) continue;
    const existing = map.get(r.emoji) || { count: 0, reacted: false };
    existing.count += 1;
    if (r.user_id === currentUserId) {
      existing.reacted = true;
    }
    map.set(r.emoji, existing);
  }

  const result: FormattedReaction[] = [];
  for (const [emoji, data] of map.entries()) {
    result.push({
      emoji,
      count: data.count,
      reacted: data.reacted,
    });
  }
  return result;
}
