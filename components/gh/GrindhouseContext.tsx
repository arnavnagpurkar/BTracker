"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { useAuth } from "@clerk/nextjs";
import type { GhProfile, GhNotice, LeaderboardRow } from "@/lib/gh/types";

interface TimerData {
  running: any;
  todaySeconds: number;
  serverNow: string;
  weekDays?: Array<{ day: string; date: string; hours: number }>;
  latestChatMsgId?: number | null;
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
  const { isLoaded, userId } = useAuth();
  const [profile, setProfile] = useState<GhProfile | null>(null);
  const [isStudying, setIsStudying] = useState(false);
  const [todaySeconds, setTodaySeconds] = useState(0);
  const [notices, setNotices] = useState<GhNotice[]>([]);
  const [timerData, setTimerData] = useState<TimerData | null>(null);
  const [leaderboardCache, setLdCache] = useState<Record<string, LeaderboardRow[]>>({});
  const [groupData, setGroupData] = useState<any>(null);

  const inFlightProfileRef = useRef<Promise<void> | null>(null);
  const inFlightTimerRef = useRef<Promise<void> | null>(null);

  const setLeaderboardCache = useCallback((period: string, rows: LeaderboardRow[]) => {
    setLdCache((prev) => ({ ...prev, [period]: rows }));
  }, []);

  const refreshProfile = useCallback(async () => {
    if (inFlightProfileRef.current) return inFlightProfileRef.current;
    const req = (async () => {
      try {
        const res = await fetch("/api/gh/me", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data.profile) setProfile(data.profile);
        }
      } catch {}
      finally {
        inFlightProfileRef.current = null;
      }
    })();
    inFlightProfileRef.current = req;
    return req;
  }, []);

  const refreshTimer = useCallback(async () => {
    if (inFlightTimerRef.current) return inFlightTimerRef.current;
    const req = (async () => {
      try {
        const res = await fetch("/api/gh/timer", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setIsStudying(!!data.running);
          setTodaySeconds(data.todaySeconds ?? 0);
          setTimerData(data);
          if (Array.isArray(data.notices)) setNotices(data.notices);
        }
      } catch {}
      finally {
        inFlightTimerRef.current = null;
      }
    })();
    inFlightTimerRef.current = req;
    return req;
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([refreshProfile(), refreshTimer()]);
  }, [refreshProfile, refreshTimer]);

  const dismissNotice = useCallback((id: string | number) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  // Fetch once Clerk auth is loaded & userId is ready (fixes 401 race condition on first mount)
  useEffect(() => {
    if (!isLoaded || !userId) return;
    refresh();
  }, [isLoaded, userId, refresh]);

  // Lightweight background sync every 3 mins ONLY while tab is visible (lets Neon scale to zero)
  useEffect(() => {
    if (!isLoaded || !userId) return;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      refreshTimer();
    }, 180_000);
    return () => clearInterval(id);
  }, [isLoaded, userId, refreshTimer]);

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
