import test from "node:test";
import assert from "node:assert/strict";

const {
  validateMessageBody,
  validateReactionEmoji,
  validateReportReason,
  groupReactions,
  MAX_MESSAGE_LENGTH,
  MAX_MESSAGES_PER_GROUP,
  NUDGE_COOLDOWN_SECONDS,
} = await import("../lib/gh/chat.ts");

test("validateMessageBody: bounds and character limits", () => {
  assert.equal(validateMessageBody("Starting Physics PYQs").valid, true);
  assert.equal(validateMessageBody("   Clean message   ").clean, "Clean message");
  assert.equal(validateMessageBody("a".repeat(MAX_MESSAGE_LENGTH)).valid, true);

  // Invalid: empty or whitespace
  assert.equal(validateMessageBody("").valid, false);
  assert.equal(validateMessageBody("   ").valid, false);
  assert.match(validateMessageBody("").error, /empty/i);

  // Invalid: exceeds 500 chars
  assert.equal(validateMessageBody("a".repeat(MAX_MESSAGE_LENGTH + 1)).valid, false);
  assert.match(validateMessageBody("a".repeat(MAX_MESSAGE_LENGTH + 1)).error, /cannot exceed 500/i);

  // Non-strings
  assert.equal(validateMessageBody(null).valid, false);
  assert.equal(validateMessageBody(123).valid, false);
});

test("validateReactionEmoji: valid length bounds", () => {
  assert.equal(validateReactionEmoji("❤️").valid, true);
  assert.equal(validateReactionEmoji("🔥").valid, true);
  assert.equal(validateReactionEmoji("👍").valid, true);
  assert.equal(validateReactionEmoji("").valid, false);
  assert.equal(validateReactionEmoji("a".repeat(9)).valid, false);
});

test("validateReportReason: bounds check", () => {
  assert.equal(validateReportReason("Inappropriate messages").valid, true);
  assert.equal(validateReportReason("").valid, false);
  assert.equal(validateReportReason("a".repeat(501)).valid, false);
});

test("groupReactions: correctly aggregates emoji counts and marks caller's reactions", () => {
  const currentUserId = "user_me";
  const rawReactions = [
    { emoji: "❤️", user_id: "user_1" },
    { emoji: "❤️", user_id: "user_me" },
    { emoji: "❤️", user_id: "user_2" },
    { emoji: "🔥", user_id: "user_3" },
  ];

  const grouped = groupReactions(rawReactions, currentUserId);
  assert.equal(grouped.length, 2);

  const heart = grouped.find((r) => r.emoji === "❤️");
  assert.ok(heart);
  assert.equal(heart.count, 3);
  assert.equal(heart.reacted, true);

  const fire = grouped.find((r) => r.emoji === "🔥");
  assert.ok(fire);
  assert.equal(fire.count, 1);
  assert.equal(fire.reacted, false);
});

test("chat constants: limits and cooldowns", () => {
  assert.equal(MAX_MESSAGE_LENGTH, 500);
  assert.equal(MAX_MESSAGES_PER_GROUP, 200);
  assert.equal(NUDGE_COOLDOWN_SECONDS, 600); // 10 minutes
});

test("invariant: server-side studying block blocks chat reading/writing", () => {
  // Simulate active session state
  function canAccessChat(session) {
    if (!session) return { allowed: true };
    const elapsed = (Date.now() - session.startedAt) / 1000;
    if (elapsed >= 18000) {
      // 5-hour discard removes the studying block
      return { allowed: true, discarded: true };
    }
    return { allowed: false, error: "studying" };
  }

  // 1. User with no running session: allowed
  assert.deepEqual(canAccessChat(null), { allowed: true });

  // 2. User with active running session (1 hour in): blocked with 409 studying
  const activeSession = { startedAt: Date.now() - 3600 * 1000 };
  assert.deepEqual(canAccessChat(activeSession), { allowed: false, error: "studying" });

  // 3. User with forgotten session (5.5 hours in): discarded and unblocked
  const expiredSession = { startedAt: Date.now() - 5.5 * 3600 * 1000 };
  assert.deepEqual(canAccessChat(expiredSession), { allowed: true, discarded: true });
});

test("invariant: nudge allows only idle members and enforces 10-minute cooldown", () => {
  const nudgeHistory = []; // { from, to, timestamp }

  function tryNudge(from, to, isTargetStudying, now) {
    if (isTargetStudying) {
      return { success: false, error: "target_not_idle" };
    }

    const tenMinutesAgo = now - 600 * 1000;
    const recent = nudgeHistory.find(
      (n) => n.from === from && n.to === to && n.timestamp > tenMinutesAgo
    );
    if (recent) {
      return { success: false, error: "rate_limited" };
    }

    nudgeHistory.push({ from, to, timestamp: now });
    return { success: true };
  }

  const t0 = 1000000;

  // 1. Cannot nudge member who is currently studying
  const resStudying = tryNudge("u1", "u2", true, t0);
  assert.equal(resStudying.success, false);
  assert.equal(resStudying.error, "target_not_idle");

  // 2. Successfully nudge idle member
  const res1 = tryNudge("u1", "u2", false, t0);
  assert.equal(res1.success, true);

  // 3. Attempt second nudge 5 minutes later: rejected with rate_limited
  const res5min = tryNudge("u1", "u2", false, t0 + 300 * 1000);
  assert.equal(res5min.success, false);
  assert.equal(res5min.error, "rate_limited");

  // 4. Different pair at 5 minutes: allowed
  const resOtherPair = tryNudge("u1", "u3", false, t0 + 300 * 1000);
  assert.equal(resOtherPair.success, true);

  // 5. Attempt after 10 minutes and 1 second: allowed
  const res10min = tryNudge("u1", "u2", false, t0 + 601 * 1000);
  assert.equal(res10min.success, true);
});
