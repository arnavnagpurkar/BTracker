import type { PomoConfig, GhSubject } from "./types";

export const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "grindhouse",
  "support",
  "help",
  "you",
  "me",
  "official",
  "mod",
  "moderator",
  "root",
  "api",
  "system",
  "null",
  "undefined",
  "bot",
  "app",
  "staff",
]);

export const CAP_SECONDS = 18000; // 5 hours in seconds
export const CAP_NOTICE_BODY =
  "Your last session ran past 5 hours, so it was removed and none of it was counted.";

export const MAX_GROUP_MEMBERS = 25;
export const EXAM_OPTIONS = [
  { key: "jee-main-2027-jan", label: "JEE Main 2027 (January)", date: "2027-01-21" },
  { key: "jee-main-2027-apr", label: "JEE Main 2027 (April)", date: "2027-04-01" },
  { key: "jee-adv-2027", label: "JEE Advanced 2027", date: "2027-05-17" },
  { key: "jee-main-2028-jan", label: "JEE Main 2028 (January)", date: "2028-01-21" },
  { key: "jee-main-2028-apr", label: "JEE Main 2028 (April)", date: "2028-04-01" },
  { key: "jee-adv-2028", label: "JEE Advanced 2028", date: "2028-05-14" },
  { key: "custom", label: "Custom date", date: "" },
] as const;

export function isValidISODate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function toDateKey(value: unknown): string {
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return "";
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  return "";
}

export function getDaysUntilDate(value: unknown, now = new Date()): number | null {
  if (!isValidISODate(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const targetDay = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.ceil((targetDay - today) / 86400000));
}

export const DEFAULT_POMO_CONFIG: PomoConfig = {
  f: 25,
  b: 5,
  l: 15,
  r: 4,
};

export const SUBJECT_NAMES = ["Physics", "Chemistry", "Maths", "Mock Test"] as const;

export const MAX_SUBJECTS = 12;

export const DEFAULT_SUBJECTS: GhSubject[] = [
  { id: 0, name: "Physics", color: "#f43f5e" },
  { id: 1, name: "Chemistry", color: "#f59e0b" },
  { id: 2, name: "Maths", color: "#3b82f6" },
  { id: 3, name: "Mock Test", color: "#8b5cf6" },
];

export function isValidSubject(s: unknown): s is number {
  return typeof s === "number" && Number.isInteger(s) && s >= 0 && s < MAX_SUBJECTS;
}

export function validateSubjects(
  input: unknown
): { valid: boolean; subjects?: GhSubject[]; error?: string } {
  if (!Array.isArray(input)) {
    return { valid: false, error: "Subjects must be an array." };
  }
  if (input.length < 1 || input.length > MAX_SUBJECTS) {
    return { valid: false, error: `Must have between 1 and ${MAX_SUBJECTS} subjects.` };
  }
  const seenIds = new Set<number>();
  const normalized: GhSubject[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") {
      return { valid: false, error: "Invalid subject entry." };
    }
    const { id, name, color } = item as Record<string, unknown>;
    if (typeof id !== "number" || !Number.isInteger(id) || id < 0 || id >= MAX_SUBJECTS) {
      return { valid: false, error: `Subject id must be an integer between 0 and ${MAX_SUBJECTS - 1}.` };
    }
    if (seenIds.has(id)) {
      return { valid: false, error: "Duplicate subject id." };
    }
    seenIds.add(id);

    if (typeof name !== "string") {
      return { valid: false, error: "Subject name must be a string." };
    }
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 30) {
      return { valid: false, error: "Subject name must be between 1 and 30 characters." };
    }

    if (typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color.trim())) {
      return { valid: false, error: "Subject color must be a 6-digit hex color (e.g. #f43f5e)." };
    }

    normalized.push({ id, name: trimmed, color: color.trim().toLowerCase() });
  }
  return { valid: true, subjects: normalized };
}

export function normalizeSubjects(input: unknown): GhSubject[] {
  let parsed = input;
  if (typeof input === "string") {
    try {
      parsed = JSON.parse(input);
    } catch {
      return DEFAULT_SUBJECTS.map((s) => ({ ...s }));
    }
  }
  const v = validateSubjects(parsed);
  if (v.valid && v.subjects) {
    return v.subjects;
  }
  return DEFAULT_SUBJECTS.map((s) => ({ ...s }));
}

export function validateUsername(username: unknown): { valid: boolean; error?: string } {
  if (typeof username !== "string") {
    return { valid: false, error: "Username must be a string." };
  }
  const trimmed = username.trim();
  if (RESERVED_USERNAMES.has(trimmed.toLowerCase())) {
    return { valid: false, error: "This username is reserved." };
  }
  if (trimmed.length < 3) {
    return { valid: false, error: "Username must be at least 3 characters." };
  }
  if (trimmed.length > 20) {
    return { valid: false, error: "Username must be at most 20 characters." };
  }
  if (/[A-Z]/.test(trimmed)) {
    return { valid: false, error: "Username must use lowercase letters only." };
  }
  if (!/^[a-z0-9_]{3,20}$/.test(trimmed)) {
    return { valid: false, error: "Username can only contain lowercase letters, numbers, and underscores." };
  }
  return { valid: true };
}

export function validateDisplayName(name: unknown): { valid: boolean; error?: string } {
  if (typeof name !== "string") {
    return { valid: false, error: "Display name must be a string." };
  }
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 50) {
    return { valid: false, error: "Display name must be between 1 and 50 characters." };
  }
  return { valid: true };
}

export function validateAvatarHue(hue: unknown): { valid: boolean; error?: string } {
  if (typeof hue !== "number" || !Number.isInteger(hue) || hue < 0 || hue > 360) {
    return { valid: false, error: "Avatar hue must be an integer between 0 and 360." };
  }
  return { valid: true };
}

export function validateGroupName(name: unknown): { valid: boolean; error?: string } {
  if (typeof name !== "string") {
    return { valid: false, error: "Group name must be a string." };
  }
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 30) {
    return { valid: false, error: "Group name must be between 2 and 30 characters." };
  }
  return { valid: true };
}

/**
 * Calculates study day as a UTC date string (YYYY-MM-DD).
 * Rule: Study day resets at 3 AM fixed India time (UTC+5:30).
 * Formula: (timestamp + 5h30m - 3h) as UTC date.
 * Net offset: +2h30m = +9,000,000 ms.
 */
export function getStudyDay(dateInput?: Date | string | number): string {
  const time =
    dateInput === undefined
      ? Date.now()
      : typeof dateInput === "number"
      ? dateInput
      : typeof dateInput === "string"
      ? new Date(dateInput).getTime()
      : dateInput.getTime();

  const shiftedMs = time + 2.5 * 3600 * 1000; // +2 hours 30 mins (03:00 AM IST reset)
  const d = new Date(shiftedMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getStudyDayDate(dateInput?: Date | string | number): Date {
  return new Date(`${getStudyDay(dateInput)}T00:00:00.000Z`);
}

export function reconcileBTrackerQuestionCount(
  sharedCount: number,
  previousBTrackerCount: number | null,
  previousBTrackerVersion: number | null,
  nextBTrackerCount: number,
  nextBTrackerVersion: number,
): { count: number; btrackerCount: number; btrackerVersion: number } {
  if (previousBTrackerVersion === null) {
    return {
      count: Math.max(sharedCount, nextBTrackerCount),
      btrackerCount: nextBTrackerCount,
      btrackerVersion: nextBTrackerVersion,
    };
  }

  if (nextBTrackerVersion <= previousBTrackerVersion) {
    return {
      count: sharedCount,
      btrackerCount: previousBTrackerCount ?? nextBTrackerCount,
      btrackerVersion: previousBTrackerVersion,
    };
  }

  return {
    count: Math.min(9999, Math.max(0, sharedCount + nextBTrackerCount - (previousBTrackerCount ?? 0))),
    btrackerCount: nextBTrackerCount,
    btrackerVersion: nextBTrackerVersion,
  };
}

/**
 * Computes period start and end study-day dates (inclusive) for leaderboard queries.
 * 'd' -> current study day
 * 'w' -> Monday of the current study-day week to current study day
 * 'm' -> 1st day of the current study-day month to current study day
 */
export function getPeriodRange(
  period: "d" | "w" | "m",
  refDate?: Date | string | number
): { period: "d" | "w" | "m"; start: string; end: string } {
  const currentDayStr = getStudyDay(refDate);
  const [year, month, day] = currentDayStr.split("-").map(Number);

  if (period === "d") {
    return { period, start: currentDayStr, end: currentDayStr };
  }

  if (period === "w") {
    // Current study day as UTC Date
    const d = new Date(Date.UTC(year, month - 1, day));
    const dayOfWeek = d.getUTCDay(); // 0 is Sunday, 1 is Monday, ...
    const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const mondayMs = d.getTime() - daysSinceMonday * 86400000;
    const mondayDate = new Date(mondayMs);
    const mYear = mondayDate.getUTCFullYear();
    const mMonth = String(mondayDate.getUTCMonth() + 1).padStart(2, "0");
    const mDay = String(mondayDate.getUTCDate()).padStart(2, "0");
    return { period, start: `${mYear}-${mMonth}-${mDay}`, end: currentDayStr };
  }

  // period === 'm'
  const startOfMonthStr = `${year}-${String(month).padStart(2, "0")}-01`;
  return { period, start: startOfMonthStr, end: currentDayStr };
}

function parseBoundedNumber(
  val: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  if (val === undefined || val === null || val === "") return fallback;
  const num = Number(val);
  if (isNaN(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * Normalizes Pomodoro settings within valid bounds:
 * focus: 1-180 min (default 25)
 * break: 1-60 min (default 5)
 * long break: 1-90 min (default 15)
 * rounds: 1-12 (default 4)
 */
export function normalizePomoConfig(input?: Partial<PomoConfig> | null): PomoConfig {
  const f = parseBoundedNumber(input?.f, DEFAULT_POMO_CONFIG.f, 1, 180);
  const b = parseBoundedNumber(input?.b, DEFAULT_POMO_CONFIG.b, 1, 60);
  const l = parseBoundedNumber(input?.l, DEFAULT_POMO_CONFIG.l, 1, 90);
  const r = parseBoundedNumber(input?.r, DEFAULT_POMO_CONFIG.r, 1, 12);
  return { f, b, l, r };
}

/**
 * Generates alternating focus / break phases in seconds.
 * Each entry is [durationInSeconds, isFocus: 1 | 0].
 */
export function phases(cfg: PomoConfig): Array<[number, number]> {
  const p: Array<[number, number]> = [];
  for (let i = 1; i <= cfg.r; i++) {
    p.push([cfg.f * 60, 1]);
    p.push([(i < cfg.r ? cfg.b : cfg.l) * 60, 0]);
  }
  return p;
}

/**
 * Computes current Pomodoro phase state for a given elapsed seconds.
 */
export function pst(
  elapsedSeconds: number,
  cfg: PomoConfig
): { rem: number; dur: number; foc: number } {
  const P = phases(cfg);
  const cycleSeconds = P.reduce((acc, p) => acc + p[0], 0);
  if (cycleSeconds <= 0) return { rem: 0, dur: 1, foc: 1 };

  let current = elapsedSeconds % cycleSeconds;
  for (const p of P) {
    if (current < p[0]) {
      return { rem: p[0] - current, dur: p[0], foc: p[1] };
    }
    current -= p[0];
  }
  return { rem: 0, dur: 1, foc: 1 };
}

/**
 * Computes total focus (study) seconds in a Pomodoro session for a given elapsed seconds.
 * Break time is excluded.
 */
export function focSecs(elapsedSeconds: number, cfg: PomoConfig): number {
  if (elapsedSeconds <= 0) return 0;
  const P = phases(cfg);
  const cycleSeconds = P.reduce((acc, p) => acc + p[0], 0);
  const cycleFocusSeconds = P.reduce((acc, p) => acc + (p[1] ? p[0] : 0), 0);
  if (cycleSeconds <= 0) return 0;

  const completedCycles = Math.floor(elapsedSeconds / cycleSeconds);
  let remainder = elapsedSeconds % cycleSeconds;
  let totalFocus = completedCycles * cycleFocusSeconds;

  for (const p of P) {
    if (remainder <= 0) break;
    const used = Math.min(remainder, p[0]);
    if (p[1]) totalFocus += used;
    remainder -= used;
  }
  return totalFocus;
}

export function isCapExceeded(elapsedSeconds: number): boolean {
  return elapsedSeconds >= CAP_SECONDS;
}

const INVITE_CHARSET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateInviteCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(Math.random() * INVITE_CHARSET.length);
    code += INVITE_CHARSET[idx];
  }
  return `GH-${code}`;
}

export function isValidInviteCode(code: unknown): boolean {
  if (typeof code !== "string") return false;
  const upper = code.trim().toUpperCase();
  if (!/^GH-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(upper)) return false;
  return true;
}
