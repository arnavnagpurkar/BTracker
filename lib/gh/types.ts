export interface GhSubject {
  id: number;
  name: string;
  color: string;
}

export interface GhProfile {
  userId: string;
  username: string;
  displayName: string;
  avatarHue: number;
  avatarUrl: string | null;
  examKey: string;
  examDate: string | null;
  dailyGoalH: number;
  qTarget: number;
  statsHidden?: boolean;
  subjects?: GhSubject[];
  createdAt: string;
}

export interface PomoConfig {
  f: number; // focus minutes (1-180)
  b: number; // break minutes (1-60)
  l: number; // long break minutes (1-90)
  r: number; // rounds (1-12)
}

export type TimerMode = "free" | "pomo";
export type SessionStatus = "running" | "saved" | "discarded";

export interface GhSession {
  id: string | number;
  userId: string;
  subject: number; // 0: Physics, 1: Chemistry, 2: Maths, 3: Mock Test
  mode: TimerMode;
  pomo: PomoConfig | null;
  startedAt: string;
  endedAt: string | null;
  countedSeconds: number | null;
  studyDay: string;
  status: SessionStatus;
}

export interface GhNotice {
  id: string | number;
  userId: string;
  kind: string;
  body: string;
  createdAt: string;
  seen: boolean;
}

export interface LeaderboardRow {
  rank: number;
  userId?: string;
  username: string;
  displayName: string;
  avatarHue: number;
  avatarUrl: string | null;
  seconds: number;
  live: boolean;
  liveFocus: boolean;
  isMe: boolean;
}
