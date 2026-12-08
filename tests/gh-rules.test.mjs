import test from "node:test";
import assert from "node:assert/strict";

// Import pure logic from lib/gh/rules.ts
// Note: Since this is run via `node --test`, we import the module directly.
const {
  validateUsername,
  validateDisplayName,
  validateAvatarHue,
  getStudyDay,
  reconcileBTrackerQuestionCount,
  toDateKey,
  getPeriodRange,
  getDaysUntilDate,
  isValidISODate,
  normalizePomoConfig,
  phases,
  pst,
  focSecs,
  isCapExceeded,
  generateInviteCode,
  isValidInviteCode,
  isValidSubject,
  validateSubjects,
  normalizeSubjects,
  DEFAULT_SUBJECTS,
  CAP_SECONDS,
  CAP_NOTICE_BODY,
  DEFAULT_POMO_CONFIG,
} = await import("../lib/gh/rules.ts");

test("validateUsername: accepts valid usernames", () => {
  assert.equal(validateUsername("aarav_jee").valid, true);
  assert.equal(validateUsername("abc").valid, true);
  assert.equal(validateUsername("user_123_456").valid, true);
  assert.equal(validateUsername("twenty_char_username").valid, true);
  assert.equal(validateUsername("twenty_char_username").error, undefined);
});

test("validateUsername: rejects invalid lengths", () => {
  assert.equal(validateUsername("ab").valid, false);
  assert.match(validateUsername("ab").error, /at least 3 characters/i);
  assert.equal(validateUsername("a".repeat(21)).valid, false);
  assert.match(validateUsername("a".repeat(21)).error, /at most 20 characters/i);
});

test("validateUsername: rejects uppercase, spaces, and invalid characters", () => {
  assert.equal(validateUsername("Aarav").valid, false);
  assert.match(validateUsername("Aarav").error, /lowercase/i);
  assert.equal(validateUsername("user name").valid, false);
  assert.equal(validateUsername("user-name").valid, false);
  assert.equal(validateUsername("user@name").valid, false);
  assert.equal(validateUsername("user.name").valid, false);
});

test("validateUsername: rejects reserved names", () => {
  const reserved = ["admin", "grindhouse", "support", "you", "me", "help", "official", "mod", "system"];
  for (const name of reserved) {
    const res = validateUsername(name);
    assert.equal(res.valid, false, `Expected '${name}' to be reserved`);
    assert.match(res.error, /reserved/i);
  }
});

test("validateDisplayName and validateAvatarHue", () => {
  assert.equal(validateDisplayName("Aarav").valid, true);
  assert.equal(validateDisplayName("").valid, false);
  assert.equal(validateDisplayName("a".repeat(51)).valid, false);

  assert.equal(validateAvatarHue(35).valid, true);
  assert.equal(validateAvatarHue(0).valid, true);
  assert.equal(validateAvatarHue(360).valid, true);
  assert.equal(validateAvatarHue(-1).valid, false);
  assert.equal(validateAvatarHue(361).valid, false);
  assert.equal(validateAvatarHue(35.5).valid, false);
});

test("getStudyDay: correctly computes 3 AM IST rollover", () => {
  // IST is UTC+5:30.
  // 3:00 AM IST on Nov 22, 2026 corresponds to Nov 21, 2026 at 21:30:00 UTC.
  // At 2:59:59 AM IST (Nov 21, 21:29:59 UTC) -> study day is 2026-11-21
  const beforeRollover = new Date("2026-11-21T21:29:59.000Z");
  assert.equal(getStudyDay(beforeRollover), "2026-11-21");

  // At 3:00:00 AM IST (Nov 21, 21:30:00 UTC) -> study day is 2026-11-22
  const atRollover = new Date("2026-11-21T21:30:00.000Z");
  assert.equal(getStudyDay(atRollover), "2026-11-22");

  // At 11:59:59 PM IST (Nov 22, 18:29:59 UTC) -> study day is 2026-11-22
  const lateNight = new Date("2026-11-22T18:29:59.000Z");
  assert.equal(getStudyDay(lateNight), "2026-11-22");

  // Next morning at 2:59:59 AM IST (Nov 22, 21:29:59 UTC) -> still 2026-11-22
  const nextEarlyMorning = new Date("2026-11-22T21:29:59.000Z");
  assert.equal(getStudyDay(nextEarlyMorning), "2026-11-22");

  // At 3:00:00 AM IST (Nov 22, 21:30:00 UTC) -> rolls over to 2026-11-23
  const nextRollover = new Date("2026-11-22T21:30:00.000Z");
  assert.equal(getStudyDay(nextRollover), "2026-11-23");
});

test("BTracker question sync reconciles corrections and ignores stale versions", () => {
  const initial = reconcileBTrackerQuestionCount(13, null, null, 73, 4);
  assert.deepEqual(initial, { count: 73, btrackerCount: 73, btrackerVersion: 4 });

  const removedMistake = reconcileBTrackerQuestionCount(73, 73, 4, 72, 5);
  assert.deepEqual(removedMistake, { count: 72, btrackerCount: 72, btrackerVersion: 5 });

  const preservesGrindhouseChanges = reconcileBTrackerQuestionCount(80, 73, 4, 72, 5);
  assert.deepEqual(preservesGrindhouseChanges, { count: 79, btrackerCount: 72, btrackerVersion: 5 });

  const staleWrite = reconcileBTrackerQuestionCount(79, 72, 5, 73, 4);
  assert.deepEqual(staleWrite, { count: 79, btrackerCount: 72, btrackerVersion: 5 });
});

test("getPeriodRange: returns correct ranges for day, week, month", () => {
  // Reference date: Wednesday Nov 25, 2026 (UTC midday) -> study day 2026-11-25
  const refWed = new Date("2026-11-25T12:00:00.000Z");

  // Day range
  const dayRange = getPeriodRange("d", refWed);
  assert.equal(dayRange.start, "2026-11-25");
  assert.equal(dayRange.end, "2026-11-25");

  // Week range (Monday start -> Nov 23 to Nov 25)
  const weekRange = getPeriodRange("w", refWed);
  assert.equal(weekRange.start, "2026-11-23");
  assert.equal(weekRange.end, "2026-11-25");

  // Month range (1st of Nov -> Nov 1 to Nov 25)
  const monthRange = getPeriodRange("m", refWed);
  assert.equal(monthRange.start, "2026-11-01");
  assert.equal(monthRange.end, "2026-11-25");

  // Sunday study day: Sunday Nov 29, 2026 -> week starts Monday Nov 23
  const refSun = new Date("2026-11-29T12:00:00.000Z");
  const sunWeek = getPeriodRange("w", refSun);
  assert.equal(sunWeek.start, "2026-11-23");
  assert.equal(sunWeek.end, "2026-11-29");

  // Monday study day: Monday Nov 23, 2026 -> week starts Monday Nov 23
  const refMon = new Date("2026-11-23T12:00:00.000Z");
  const monWeek = getPeriodRange("w", refMon);
  assert.equal(monWeek.start, "2026-11-23");
  assert.equal(monWeek.end, "2026-11-23");
});

test("toDateKey: normalizes database date values", () => {
  assert.equal(toDateKey("2026-12-03"), "2026-12-03");
  assert.equal(toDateKey("2026-12-03T00:00:00.000Z"), "2026-12-03");
  assert.equal(toDateKey(new Date(2026, 11, 3)), "2026-12-03");
  assert.equal(toDateKey("not-a-date"), "");
  assert.equal(toDateKey(new Date("invalid")), "");
});

test("exam date helpers reject invalid dates and return a non-negative countdown", () => {
  const now = new Date(2026, 11, 3, 23, 59);
  assert.equal(isValidISODate("2027-01-21"), true);
  assert.equal(isValidISODate("2027-02-29"), false);
  assert.equal(getDaysUntilDate("2026-12-04", now), 1);
  assert.equal(getDaysUntilDate("2026-12-03", now), 0);
  assert.equal(getDaysUntilDate("not-a-date", now), null);
  assert.equal(getDaysUntilDate("", now), null);
});

test("normalizePomoConfig: applies default and enforces bounds", () => {
  const def = normalizePomoConfig();
  assert.deepEqual(def, DEFAULT_POMO_CONFIG);

  const clampedLow = normalizePomoConfig({ f: -5, b: 0, l: -10, r: 0 });
  assert.deepEqual(clampedLow, { f: 1, b: 1, l: 1, r: 1 });

  const clampedHigh = normalizePomoConfig({ f: 500, b: 100, l: 200, r: 50 });
  assert.deepEqual(clampedHigh, { f: 180, b: 60, l: 90, r: 12 });
});

test("Pomodoro math: phases, pst, and focSecs", () => {
  const cfg = { f: 25, b: 5, l: 15, r: 4 };
  const p = phases(cfg);
  assert.equal(p.length, 8); // 4 rounds * 2 phases
  // Focus rounds 1..4: 25 min = 1500s
  assert.deepEqual(p[0], [1500, 1]); // Round 1 focus
  assert.deepEqual(p[1], [300, 0]);  // Round 1 short break
  assert.deepEqual(p[6], [1500, 1]); // Round 4 focus
  assert.deepEqual(p[7], [900, 0]);  // Round 4 long break (15 min = 900s)

  // 10 minutes into first focus (600s elapsed)
  const st1 = pst(600, cfg);
  assert.equal(st1.foc, 1);
  assert.equal(st1.rem, 900); // 1500 - 600
  assert.equal(focSecs(600, cfg), 600);

  // At 25 minutes (1500s elapsed): exactly starts short break
  const st2 = pst(1500, cfg);
  assert.equal(st2.foc, 0);
  assert.equal(st2.dur, 300);
  assert.equal(st2.rem, 300);
  assert.equal(focSecs(1500, cfg), 1500);

  // 2 minutes into break (1620s elapsed): focus time stays at 1500s
  const st3 = pst(1620, cfg);
  assert.equal(st3.foc, 0);
  assert.equal(st3.rem, 180); // 300 - 120
  assert.equal(focSecs(1620, cfg), 1500);

  // In Round 2 focus (1800s elapsed + 300s = 2100s elapsed): focus time is 1500 + 300 = 1800s
  assert.equal(focSecs(2100, cfg), 1800);

  // Full cycle = 3*(1500+300) + (1500+900) = 5400 + 2400 = 7800s.
  // Full cycle focus = 4 * 1500 = 6000s.
  assert.equal(focSecs(7800, cfg), 6000);
});

test("5-hour cap threshold and notice", () => {
  assert.equal(CAP_SECONDS, 18000);
  assert.equal(isCapExceeded(17999), false);
  assert.equal(isCapExceeded(18000), true);
  assert.equal(isCapExceeded(18001), true);
  assert.equal(
    CAP_NOTICE_BODY,
    "Your last session ran past 5 hours, so it was removed and none of it was counted."
  );
});

test("invite codes: generation and validation", () => {
  for (let i = 0; i < 20; i++) {
    const code = generateInviteCode();
    assert.match(code, /^GH-[A-Z0-9]{4}$/);
    assert.equal(isValidInviteCode(code), true);
  }

  assert.equal(isValidInviteCode("GH-7K2Q"), true);
  assert.equal(isValidInviteCode("GH-ABCD"), true);
  // Rejects look-alikes 0, 1, I, O, L
  assert.equal(isValidInviteCode("GH-7K20"), false);
  assert.equal(isValidInviteCode("GH-7K2I"), false);
  assert.equal(isValidInviteCode("GH-7K2O"), false);
  assert.equal(isValidInviteCode("GH-7K2L"), false);
  assert.equal(isValidInviteCode("GH-1234"), false);
  // Rejects invalid formats
  assert.equal(isValidInviteCode("7K2Q"), false);
  assert.equal(isValidInviteCode("GH-7K2"), false);
  assert.equal(isValidInviteCode("GH-7K2QQ"), false);
});

test("isValidSubject: accepts 0 through 11 and rejects out of range", () => {
  for (let i = 0; i <= 11; i++) {
    assert.equal(isValidSubject(i), true);
  }

  assert.equal(isValidSubject(-1), false);
  assert.equal(isValidSubject(12), false);
  assert.equal(isValidSubject("1"), false);
  assert.equal(isValidSubject(null), false);
  assert.equal(isValidSubject(undefined), false);
});

test("validateSubjects and normalizeSubjects: validate bounds, colors, and JSON parsing", () => {
  const valid = validateSubjects([
    { id: 0, name: "Physics", color: "#F43F5E" },
    { id: 4, name: "Organic Chem", color: "#10b981" },
  ]);
  assert.equal(valid.valid, true);
  assert.equal(valid.subjects?.[0].color, "#f43f5e");

  assert.equal(validateSubjects([]).valid, false);
  assert.equal(validateSubjects([{ id: 0, name: "Dup", color: "#ffffff" }, { id: 0, name: "Dup2", color: "#000000" }]).valid, false);
  assert.equal(validateSubjects([{ id: 0, name: "BadColor", color: "red" }]).valid, false);
  assert.equal(validateSubjects([{ id: 12, name: "OutOfRange", color: "#ffffff" }]).valid, false);

  const parsed = normalizeSubjects(JSON.stringify([{ id: 2, name: "Calculus", color: "#3b82f6" }]));
  assert.deepEqual(parsed, [{ id: 2, name: "Calculus", color: "#3b82f6" }]);
  assert.deepEqual(normalizeSubjects("not-json"), DEFAULT_SUBJECTS);
  assert.deepEqual(normalizeSubjects(null), DEFAULT_SUBJECTS);
});
