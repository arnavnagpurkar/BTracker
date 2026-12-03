"use client";

/**
 * GrindhouseContext — shared global state so switching between Focus, Board,
 * and other views is instant (zero latency) with stale-while-revalidate caching.
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import type { GhProfile, GhNotice, LeaderboardRow } from "@/lib/gh/types";

interface TimerData {
  running: any;
  todaySeconds: number;
  serverNow: string;
  weekDays?: Array<{ day: string; date: string; hours: number }>;
}

interface GrindhouseState {
  profile: GhProfile | null;
  isStudying: boolean;
  todaySeconds: number;
  notices: GhNotice[];
  timerData: TimerData | null;
  leaderboardCache: Record<string, LeaderboardRow[]>;
  groupData: any;
  setTimerData: React.Dispatch<React.SetStateAction<TimerData | null>>;
  setProfile: React.Dispatch<React.SetStateAction<GhProfile | null>>;
  setIsStudying: React.Dispatch<React.SetStateAction<boolean>>;
  setLeaderboardCache: (period: string, rows: LeaderboardRow[]) => void;
  setGroupData: (group: any) => void;
  refreshProfile: () => Promise<void>;
  refreshTimer: () => Promise<void>;
  refresh: () => Promise<void>;
  dismissNotice: (id: string | number) => void;
}

const Ctx = createContext<GrindhouseState | null>(null);

export function useGrindhouse() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useGrindhouse must be used inside GrindhouseProvider");
  return ctx;
}

export function GrindhouseProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<GhProfile | null>(null);
  const [isStudying, setIsStudying] = useState(false);
  const [todaySeconds, setTodaySeconds] = useState(0);
  const [notices, setNotices] = useState<GhNotice[]>([]);
  const [timerData, setTimerData] = useState<TimerData | null>(null);
  const [leaderboardCache, setLdCache] = useState<Record<string, LeaderboardRow[]>>({});
  const [groupData, setGroupData] = useState<any>(null);

  const initialised = useRef(false);

  const setLeaderboardCache = useCallback((period: string, rows: LeaderboardRow[]) => {
    setLdCache((prev) => ({ ...prev, [period]: rows }));
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/gh/me");
      if (res.ok) {
        const data = await res.json();
        if (data.profile) setProfile(data.profile);
      }
    } catch {}
  }, []);

  const refreshTimer = useCallback(async () => {
    try {
      const res = await fetch("/api/gh/timer");
      if (res.ok) {
        const data = await res.json();
        setIsStudying(!!data.running);
        setTodaySeconds(data.todaySeconds ?? 0);
        setTimerData(data);
        if (Array.isArray(data.notices)) setNotices(data.notices);
      }
    } catch {}
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([refreshProfile(), refreshTimer()]);
  }, [refreshProfile, refreshTimer]);

  const dismissNotice = useCallback((id: string | number) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  // Initial fetch on mount
  useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;
    refresh();
  }, [refresh]);

  // Lightweight background sync every 2 mins ONLY while tab is visible (skips redundant /me calls)
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      refreshTimer();
    }, 120_000);
    return () => clearInterval(id);
  }, [refreshTimer]);

  return (
    <Ctx.Provider
      value={{
        profile,
        isStudying,
        todaySeconds,
        notices,
        timerData,
        leaderboardCache,
        groupData,
        setTimerData,
        setProfile,
        setIsStudying,
        setLeaderboardCache,
        setGroupData,
        refreshProfile,
        refreshTimer,
        refresh,
        dismissNotice,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
