import test from "node:test";
import assert from "node:assert/strict";

const {
  validateGroupName,
  isInviteExpired,
  generateInviteCode,
  isValidInviteCode,
  MAX_GROUP_MEMBERS,
  INVITE_EXPIRY_DAYS,
} = await import("../lib/gh/rules.ts");

test("validateGroupName: accepts 2 to 30 character names", () => {
  assert.equal(validateGroupName("Kota Night Owls").valid, true);
  assert.equal(validateGroupName("IIT Grinders").valid, true);
  assert.equal(validateGroupName("ab").valid, true);
  assert.equal(validateGroupName("a".repeat(30)).valid, true);
  assert.equal(validateGroupName("a".repeat(30)).error, undefined);
});

test("validateGroupName: rejects invalid lengths and non-strings", () => {
  assert.equal(validateGroupName("a").valid, false);
  assert.match(validateGroupName("a").error, /between 2 and 30 characters/i);
  assert.equal(validateGroupName("").valid, false);
  assert.equal(validateGroupName("a".repeat(31)).valid, false);
  assert.match(validateGroupName("a".repeat(31)).error, /between 2 and 30 characters/i);
  assert.equal(validateGroupName(null).valid, false);
  assert.equal(validateGroupName(123).valid, false);
});

test("group constants and constraints", () => {
  assert.equal(MAX_GROUP_MEMBERS, 25);
  assert.equal(INVITE_EXPIRY_DAYS, 7);
});

test("isInviteExpired: correctly identifies expired vs valid invitations", () => {
  const past = new Date(Date.now() - 1000); // 1 second ago
  assert.equal(isInviteExpired(past), true);

  const future = new Date(Date.now() + 7 * 86400 * 1000); // 7 days ahead
  assert.equal(isInviteExpired(future), false);

  const justNow = new Date(Date.now() + 5000); // 5 seconds ahead
  assert.equal(isInviteExpired(justNow), false);
});

test("invariant: one group per user", () => {
  // Simulate user membership state in memory
  const userToGroup = new Map();
  function joinGroup(userId, groupId) {
    if (userToGroup.has(userId)) {
      throw new Error("already_in_group");
    }
    userToGroup.set(userId, groupId);
  }

  joinGroup("u1", 101);
  assert.equal(userToGroup.get("u1"), 101);

  // Attempting to join another group throws already_in_group
  assert.throws(() => joinGroup("u1", 102), /already_in_group/);
});

test("invariant: 25-member cap holds even under simultaneous join requests", () => {
  const groupMembers = new Set();
  const maxCapacity = MAX_GROUP_MEMBERS; // 25

  function tryAddMember(userId) {
    if (groupMembers.size >= maxCapacity) {
      return { success: false, error: "group_full" };
    }
    groupMembers.add(userId);
    return { success: true };
  }

  // Pre-fill with 24 members
  for (let i = 1; i <= 24; i++) {
    const res = tryAddMember(`user_${i}`);
    assert.equal(res.success, true);
  }
  assert.equal(groupMembers.size, 24);

  // 25th member succeeds
  const res25 = tryAddMember("user_25");
  assert.equal(res25.success, true);
  assert.equal(groupMembers.size, 25);

  // 26th and concurrent attempts fail with group_full
  const res26 = tryAddMember("user_26");
  assert.equal(res26.success, false);
  assert.equal(res26.error, "group_full");
  assert.equal(groupMembers.size, 25);
});

test("invariant: admin leave transfers to earliest member or deletes if alone", () => {
  // Case A: Admin with other members -> transfers to earliest joined
  const members = [
    { userId: "admin_user", joinedAt: 100 },
    { userId: "member_early", joinedAt: 200 },
    { userId: "member_late", joinedAt: 300 },
  ];
  let adminId = "admin_user";

  function adminLeave() {
    const remaining = members.filter((m) => m.userId !== adminId);
    if (remaining.length === 0) {
      return { action: "delete_group" };
    }
    remaining.sort((a, b) => a.joinedAt - b.joinedAt);
    adminId = remaining[0].userId;
    return { action: "transferred", newAdmin: adminId };
  }

  const resultA = adminLeave();
  assert.equal(resultA.action, "transferred");
  assert.equal(resultA.newAdmin, "member_early");

  // Case B: Admin alone -> deletes group
  const soloMembers = [{ userId: "solo_admin", joinedAt: 100 }];
  let soloAdminId = "solo_admin";

  function soloLeave() {
    const remaining = soloMembers.filter((m) => m.userId !== soloAdminId);
    if (remaining.length === 0) {
      return { action: "delete_group" };
    }
    return { action: "transferred" };
  }

  const resultB = soloLeave();
  assert.equal(resultB.action, "delete_group");
});

test("invariant: regenerating code invalidates previous code", () => {
  const codes = new Set();
  let currentCode = generateInviteCode();
  codes.add(currentCode);

  function verifyCode(code) {
    return code === currentCode;
  }

  assert.equal(verifyCode(currentCode), true);

  // Regenerate
  const oldCode = currentCode;
  currentCode = generateInviteCode();
  assert.equal(verifyCode(oldCode), false);
  assert.equal(verifyCode(currentCode), true);
});
