import type { GhProfile, PomoConfig } from "./types";
import { generateInviteCode, getStudyDay, focSecs, isCapExceeded, DEFAULT_SUBJECTS } from "./rules";
import { currentUser } from "@clerk/nextjs/server";

export interface DevSession {
  id: number;
  userId: string;
  subject: number;
  mode: "free" | "pomo";
  pomo: PomoConfig | null;
  startedAt: string;
  endedAt: string | null;
  studyDay: string;
  status: "running" | "saved" | "discarded";
  countedSeconds: number;
}

export interface DevGroupMember {
  userId: string;
  role: "admin" | "member";
  joinedAt: string;
}

export interface DevGroup {
  id: number;
  name: string;
  code: string;
  adminId: string;
  createdAt: string;
  members: DevGroupMember[];
}

export interface DevMessage {
  id: number;
  groupId: number;
  userId: string;
  body: string;
  createdAt: string;
}

interface GhDevStore {
  profiles: Map<string, GhProfile>;
  sessions: DevSession[];
  questions: Map<string, number>;
  questionSources: Map<string, { btrackerCount: number; btrackerVersion: number }>;
  groups: Map<number, DevGroup>;
  messages: DevMessage[];
  nudges: Map<string, number>;
  nextSessionId: number;
  nextGroupId: number;
  nextMessageId: number;
}

const g = globalThis as unknown as { __ghDevStore?: GhDevStore };

export function getDevStore(): GhDevStore {
  if (!g.__ghDevStore) {
    g.__ghDevStore = {
      profiles: new Map(),
      sessions: [],
      questions: new Map(),
      questionSources: new Map(),
      groups: new Map(),
      messages: [],
      nudges: new Map(),
      nextSessionId: 1,
      nextGroupId: 1,
      nextMessageId: 1,
    };
  }
  return g.__ghDevStore;
}

export function isDbConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  return Boolean(url && !url.includes("@host/"));
}

export function ensureDevProfile(userId: string, usernameHint?: string | null): GhProfile {
  const store = getDevStore();
  const existing = store.profiles.get(userId);
  if (existing) return existing;

  const uname = (usernameHint || `user_${userId.slice(-6)}`).toLowerCase().replace(/[^a-z0-9_]/g, "");
  const created: GhProfile = {
    userId,
    username: uname,
    displayName: usernameHint || uname,
    avatarHue: 35,
    avatarUrl: null,
    examKey: "jee-main-2027-jan",
    examDate: "2027-01-21",
    dailyGoalH: 8,
    qTarget: 50,
    statsHidden: false,
    subjects: DEFAULT_SUBJECTS.map((s) => ({ ...s })),
    createdAt: new Date().toISOString(),
  };
  store.profiles.set(userId, created);
  return created;
}

export async function syncDevProfileFromClerk(userId: string): Promise<GhProfile> {
  const store = getDevStore();
  const existing = store.profiles.get(userId);
  if (existing && !existing.username.startsWith("user_")) {
    return existing;
  }

  try {
    const u = await currentUser();
    if (u && u.id === userId) {
      const uname = (u.username || existing?.username || `user_${userId.slice(-6)}`)
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "");
      const dname = u.firstName
        ? [u.firstName, u.lastName].filter(Boolean).join(" ")
        : u.username || existing?.displayName || uname;
      const synced: GhProfile = {
        userId,
        username: uname,
        displayName: dname,
        avatarHue: existing?.avatarHue ?? 35,
        avatarUrl: u.imageUrl ?? existing?.avatarUrl ?? null,
        examKey: existing?.examKey ?? "jee-main-2027-jan",
        examDate: existing?.examDate ?? "2027-01-21",
        dailyGoalH: existing?.dailyGoalH ?? 8,
        qTarget: existing?.qTarget ?? 50,
        statsHidden: existing?.statsHidden ?? false,
        subjects: existing?.subjects ?? DEFAULT_SUBJECTS.map((s) => ({ ...s })),
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      store.profiles.set(userId, synced);
      return synced;
    }
  } catch {
    // Fallback to synchronous ensureDevProfile if currentUser() is unavailable
  }

  return ensureDevProfile(userId);
}

export function generateDevGroupCode(): string {
  const store = getDevStore();
  const existing = new Set(Array.from(store.groups.values()).map((gr) => gr.code));
  let code = generateInviteCode();
  while (existing.has(code)) {
    code = generateInviteCode();
  }
  return code;
}

export function getDevGroupForUser(userId: string) {
  const store = getDevStore();
  const currentStudyDay = getStudyDay();
  for (const grp of store.groups.values()) {
    const member = grp.members.find((m) => m.userId === userId);
    if (member) {
      return {
        id: grp.id,
        name: grp.name,
        code: grp.code,
        adminId: grp.adminId,
        isAdmin: grp.adminId === userId,
        createdAt: grp.createdAt,
        role: member.role,
        members: grp.members.map((m) => {
          const prof = ensureDevProfile(m.userId);
          const running = store.sessions.find((s) => s.userId === m.userId && s.status === "running");
          let todaySeconds = store.sessions
            .filter((s) => s.userId === m.userId && s.status === "saved" && s.studyDay === currentStudyDay)
            .reduce((acc, s) => acc + s.countedSeconds, 0);

          let live = false;
          let subject: number | null = null;
          let studyingSeconds = 0;
          if (running) {
            const elapsed = Math.max(0, (Date.now() - new Date(running.startedAt).getTime()) / 1000);
            if (!isCapExceeded(elapsed)) {
              live = true;
              subject = running.subject;
              studyingSeconds = Math.floor(
                running.mode === "pomo" && running.pomo ? focSecs(elapsed, running.pomo) : elapsed
              );
              todaySeconds += studyingSeconds;
            }
          }

          return {
            userId: m.userId,
            username: prof.username,
            displayName: prof.displayName,
            avatarHue: prof.avatarHue,
            avatarUrl: prof.avatarUrl ?? null,
            isAdmin: grp.adminId === m.userId,
            isMe: m.userId === userId,
            role: m.role,
            joinedAt: m.joinedAt,
            live,
            studying: live,
            subject,
            studyingSeconds,
            idleMinutes: null,
            todaySeconds,
          };
        }),
        pendingInvites: [],
      };
    }
  }
  return null;
}
