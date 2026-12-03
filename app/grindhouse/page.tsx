"use client";

import React, { useState, useEffect, useRef } from "react";
import { useGrindhouse } from "@/components/gh/GrindhouseContext";
import {
  SUBJECT_NAMES,
  DEFAULT_POMO_CONFIG,
  phases,
  pst,
  focSecs,
  getStudyDay,
} from "@/lib/gh/rules";
import type { PomoConfig } from "@/lib/gh/types";

const SUBJECTS = [
  { name: "Physics", color: "#f43f5e" },
  { name: "Chemistry", color: "#f59e0b" },
  { name: "Maths", color: "#3b82f6" },
  { name: "Mock Test", color: "#8b5cf6" },
];

const f2 = (n: number) => String(Math.floor(n)).padStart(2, "0");
const fmt = (s: number) =>
  `${f2(s / 3600)}:${f2((s % 3600) / 60)}:${f2(s % 60)}`;
const fm = (s: number) => `${f2(s / 60)}:${f2(s % 60)}`;
const POMO_LIMITS: Record<keyof PomoConfig, [number, number]> = {
  f: [1, 180],
  b: [1, 60],
  l: [1, 90],
  r: [1, 12],
};

export default function FocusPage() {
  const { profile, timerData, setTimerData, setIsStudying } = useGrindhouse();

  const [subject, setSubject] = useState(timerData?.running?.subject ?? 0);
  const [mode, setMode] = useState<"free" | "pomo">(timerData?.running?.mode ?? "free");
  const [pomoCfg, setPomoCfg] = useState<PomoConfig>(timerData?.running?.pomo ?? DEFAULT_POMO_CONFIG);
  const [pomoInputs, setPomoInputs] = useState<Record<keyof PomoConfig, string>>({
    f: String(timerData?.running?.pomo?.f ?? DEFAULT_POMO_CONFIG.f),
    b: String(timerData?.running?.pomo?.b ?? DEFAULT_POMO_CONFIG.b),
    l: String(timerData?.running?.pomo?.l ?? DEFAULT_POMO_CONFIG.l),
    r: String(timerData?.running?.pomo?.r ?? DEFAULT_POMO_CONFIG.r),
  });
  const [isRunning, setIsRunning] = useState(!!timerData?.running);
  const [activeSession, setActiveSession] = useState<any>(timerData?.running ?? null);
  const [elapsed, setElapsed] = useState(0);
  const [todaySeconds, setTodaySeconds] = useState(timerData?.todaySeconds ?? 0);
  const [goalHours, setGoalHours] = useState(profile?.dailyGoalH ?? 8);
  const [questions, setQuestions] = useState(0);
  const [questionsInput, setQuestionsInput] = useState("0");
  const [qTarget, setQTarget] = useState(profile?.qTarget ?? 50);
  const questionSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const questionSaveSequence = useRef(0);
  const questionSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const questionSavePending = useRef(false);
  const [weekDays, setWeekDays] = useState<Array<{ day: string; date: string; hours: number }>>([
    { day: "Mon", date: "", hours: 0 },
    { day: "Tue", date: "", hours: 0 },
    { day: "Wed", date: "", hours: 0 },
    { day: "Thu", date: "", hours: 0 },
    { day: "Fri", date: "", hours: 0 },
    { day: "Sat", date: "", hours: 0 },
    { day: "Sun", date: "", hours: 0 },
  ]);
  const [toastMessage, setToastMessage] = useState("");

  const lastPhaseRef = useRef<string>("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 2400);
  };

  useEffect(() => {
    setPomoInputs({
      f: String(pomoCfg.f),
      b: String(pomoCfg.b),
      l: String(pomoCfg.l),
      r: String(pomoCfg.r),
    });
  }, [pomoCfg.f, pomoCfg.b, pomoCfg.l, pomoCfg.r]);

  const updatePomoInput = (field: keyof PomoConfig, value: string) => {
    setPomoInputs((current) => ({ ...current, [field]: value }));
    if (!value) return;

    const parsed = Number(value);
    const [min, max] = POMO_LIMITS[field];
    if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
      setPomoCfg((current) => ({ ...current, [field]: parsed }));
    }
  };

  const commitPomoInput = (field: keyof PomoConfig) => {
    const [min, max] = POMO_LIMITS[field];
    const parsed = Number(pomoInputs[field]);
    const value = pomoInputs[field] && Number.isFinite(parsed)
      ? Math.max(min, Math.min(max, Math.round(parsed)))
      : pomoCfg[field];
    setPomoCfg((current) => ({ ...current, [field]: value }));
    setPomoInputs((current) => ({ ...current, [field]: String(value) }));
  };

  useEffect(() => {
    if (!profile) return;
    setGoalHours(profile.dailyGoalH ?? 8);
    setQTarget(profile.qTarget ?? 50);
  }, [profile?.dailyGoalH, profile?.qTarget]);

  useEffect(() => {
    if (!timerData) return;

    setTodaySeconds(timerData.todaySeconds ?? 0);
    if (Array.isArray(timerData.weekDays) && timerData.weekDays.length === 7) {
      setWeekDays(timerData.weekDays);
    }

    const running = timerData.running;
    if (!running) {
      setIsRunning(false);
      setActiveSession(null);
      setIsStudying(false);
      setElapsed(0);
      return;
    }

    setIsRunning(true);
    setIsStudying(true);
    setActiveSession(running);
    setSubject(running.subject);
    setMode(running.mode);
    if (running.pomo) setPomoCfg(running.pomo);

    const serverNowMs = new Date(timerData.serverNow).getTime();
    const startedMs = new Date(running.startedAt).getTime();
    if (Number.isFinite(serverNowMs) && Number.isFinite(startedMs)) {
      setElapsed(Math.max(0, Math.floor((serverNowMs - startedMs) / 1000)));
    }
  }, [timerData, setIsStudying]);

  // Sync profile & timer status on load
  const fetchStatus = async () => {
    try {
      const [timerRes, meRes] = await Promise.all([
        fetch("/api/gh/timer"),
        fetch("/api/gh/me"),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData.profile) {
          setGoalHours(meData.profile.dailyGoalH || 8);
          setQTarget(meData.profile.qTarget || 50);
        }
      }

      if (timerRes.ok) {
        const data = await timerRes.json();
        setTimerData(data);
        setIsStudying(!!data.running);
        setTodaySeconds(data.todaySeconds || 0);
        if (Array.isArray(data.weekDays) && data.weekDays.length === 7) {
          setWeekDays(data.weekDays);
        }

        if (data.running) {
          const s = data.running;
          setIsRunning(true);
          setActiveSession(s);
          setSubject(s.subject);
          setMode(s.mode);
          if (s.pomo) setPomoCfg(s.pomo);

          // Calculate server-aligned elapsed seconds
          const serverNowMs = new Date(data.serverNow).getTime();
          const startedMs = new Date(s.startedAt).getTime();
          const initialElapsed = Math.max(0, Math.floor((serverNowMs - startedMs) / 1000));
          setElapsed(initialElapsed);
        } else {
          setIsRunning(false);
          setActiveSession(null);
          setElapsed(0);
        }
      }
    } catch {}
  };

  const fetchQuestions = async (showError = true) => {
    const requestSequence = questionSaveSequence.current;
    try {
      const res = await fetch("/api/gh/questions");
      if (!res.ok) {
        if (showError && requestSequence === questionSaveSequence.current) {
          const err = await res.json().catch(() => ({}));
          showToast(err.error || "Could not load question count.");
        }
        return;
      }
      if (requestSequence === questionSaveSequence.current) {
        const data = await res.json();
        const val = typeof data.n === "number" ? data.n : 0;
        setQuestions(val);
        setQuestionsInput(String(val));
      }
    } catch {
      if (showError && requestSequence === questionSaveSequence.current) {
        showToast("Network error loading question count.");
      }
    }
  };

  const persistQuestionCount = (count: number, syncInput = true, delta?: number) => {
    const sequence = ++questionSaveSequence.current;
    questionSavePending.current = true;
    const write = questionSaveQueue.current
      .then(async () => {
        const res = await fetch("/api/gh/questions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(delta === undefined ? { n: count } : { delta }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Could not save question count.");
        }
        if (sequence === questionSaveSequence.current && typeof data.n === "number") {
          setQuestions(data.n);
          if (syncInput) setQuestionsInput(String(data.n));
        }
      })
      .catch(async (err: unknown) => {
        if (sequence === questionSaveSequence.current) {
          showToast(err instanceof Error ? err.message : "Could not save question count.");
          await fetchQuestions(false);
        }
      })
      .finally(() => {
        if (sequence === questionSaveSequence.current) questionSavePending.current = false;
      });
    questionSaveQueue.current = write;
    return write;
  };

  const handleUpdateQuestions = async (newCount: number, delta?: number) => {
    const val = Math.min(9999, Math.max(0, Math.floor(newCount)));
    setQuestions(val);
    setQuestionsInput(String(val));
    if (questionSaveTimer.current) clearTimeout(questionSaveTimer.current);
    await persistQuestionCount(val, true, delta);
  };

  useEffect(() => {
    fetchStatus();
    fetchQuestions();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchStatus();
        fetchQuestions();
      }
    };
    window.addEventListener("focus", () => {
      fetchStatus();
      fetchQuestions();
    });
    document.addEventListener("visibilitychange", onVisibility);
    const questionRefresh = window.setInterval(() => {
      const editingQuestions = document.activeElement?.getAttribute("aria-label") === "Questions today";
      if (document.visibilityState === "visible" && !editingQuestions && !questionSaveTimer.current && !questionSavePending.current) {
        fetchQuestions(false);
      }
    }, 15000);
    return () => {
      window.removeEventListener("focus", fetchStatus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(questionRefresh);
      if (questionSaveTimer.current) clearTimeout(questionSaveTimer.current);
    };
  }, []);

  // Tick the clock every second while timer is running
  useEffect(() => {
    if (!isRunning) return;

    const interval = setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= 18000) {
          // 5-hour limit reached
          setIsRunning(false);
          showToast("Session reached 5 hours and was discarded.");
          fetchStatus();
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isRunning]);

  // Handle phase changes in Pomodoro mode
  useEffect(() => {
    if (!isRunning || mode !== "pomo") return;
    const p = pst(elapsed, pomoCfg);
    const currentPhase = p.foc ? "Focus" : "Break time";
    if (lastPhaseRef.current && lastPhaseRef.current !== currentPhase) {
      showToast(p.foc ? "Back to focus!" : "Break time, step away");
    }
    lastPhaseRef.current = currentPhase;
  }, [elapsed, isRunning, mode, pomoCfg]);

  const handleStart = async () => {
    try {
      const res = await fetch("/api/gh/timer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "start",
          subject,
          mode,
          pomo: mode === "pomo" ? pomoCfg : undefined,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setIsRunning(true);
        setIsStudying(true);
        setActiveSession(data.running);
        setTimerData((previous) =>
          previous
            ? { ...previous, running: data.running, serverNow: new Date().toISOString() }
            : { running: data.running, todaySeconds, serverNow: new Date().toISOString() }
        );
        setElapsed(0);
        lastPhaseRef.current = "";
        showToast(`Started studying ${SUBJECTS[subject].name}`);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not start timer");
      }
    } catch {
      showToast("Network error starting timer");
    }
  };

  const handleStop = async () => {
    try {
      const res = await fetch("/api/gh/timer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      });

      if (res.ok) {
        const data = await res.json();
        setIsRunning(false);
        setIsStudying(false);
        setActiveSession(null);
        if (data.discarded) {
          showToast("Session ran past 5 hours and was removed.");
        } else {
          showToast(`Saved ${fmt(data.seconds)} of ${SUBJECTS[subject].name}`);
        }
        setElapsed(0);
        fetchStatus();
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not stop timer");
      }
    } catch {
      showToast("Network error stopping timer");
    }
  };

  // Clock display calculations
  let clockText = "00:00:00";
  let phaseText = "Ready";
  let arcFraction = 0;

  if (mode === "pomo") {
    const p = pst(elapsed, pomoCfg);
    arcFraction = isRunning ? p.rem / p.dur : 1;
    clockText = fm(p.rem);
    phaseText = !isRunning ? `Ready: ${pomoCfg.f} min focus` : p.foc ? "Focus" : "Break time";
  } else {
    arcFraction = (elapsed % 3600) / 3600;
    clockText = fmt(elapsed);
    phaseText = isRunning ? `Studying ${SUBJECTS[subject].name}` : "Ready";
  }

  const liveFocusSeconds =
    mode === "pomo" ? focSecs(elapsed, pomoCfg) : elapsed;
  const currentTotalTodaySeconds = todaySeconds + (isRunning ? liveFocusSeconds : 0);
  const totalTodayHours = currentTotalTodaySeconds / 3600;

  // Arc stroke offset (816.8 is 2 * PI * 130)
  const arcDashOffset = 816.8 * (1 - (isRunning ? arcFraction : 0));
  const currentColor = SUBJECTS[subject].color;

  return (
    <section className="view on" id="timer">
      <div className="grid g2">
        {/* Left Timer Card */}
        <div className={`card ${isRunning ? "running" : ""}`} id="tcard" style={{ "--sc": currentColor } as any}>
          {/* Mode Switcher */}
          <div className="seg">
            <div>
              <button
                className={mode === "free" ? "on" : ""}
                onClick={() => {
                  if (isRunning) return showToast("Stop the timer to switch mode");
                  setMode("free");
                }}
              >
                Stop &amp; go
              </button>
              <button
                className={mode === "pomo" ? "on" : ""}
                onClick={() => {
                  if (isRunning) return showToast("Stop the timer to switch mode");
                  setMode("pomo");
                }}
              >
                Pomodoro
              </button>
            </div>
          </div>

          {/* Pomodoro Settings */}
          <div className={`pset ${mode === "pomo" ? "on" : ""}`}>
            <label>
              Focus (min)
              <input
                type="number"
                min={1}
                max={180}
                value={pomoInputs.f}
                disabled={isRunning}
                onChange={(e) => updatePomoInput("f", e.target.value)}
                onBlur={() => commitPomoInput("f")}
              />
            </label>
            <label>
              Break (min)
              <input
                type="number"
                min={1}
                max={60}
                value={pomoInputs.b}
                disabled={isRunning}
                onChange={(e) => updatePomoInput("b", e.target.value)}
                onBlur={() => commitPomoInput("b")}
              />
            </label>
            <label>
              Long break
              <input
                type="number"
                min={1}
                max={90}
                value={pomoInputs.l}
                disabled={isRunning}
                onChange={(e) => updatePomoInput("l", e.target.value)}
                onBlur={() => commitPomoInput("l")}
              />
            </label>
            <label>
              Rounds
              <input
                type="number"
                min={1}
                max={12}
                value={pomoInputs.r}
                disabled={isRunning}
                onChange={(e) => updatePomoInput("r", e.target.value)}
                onBlur={() => commitPomoInput("r")}
              />
            </label>
          </div>

          {/* Central Ring SVG */}
          <div className="ringbox">
            <svg viewBox="0 0 300 300">
              <circle cx="150" cy="150" r="130" fill="none" stroke="var(--hi)" strokeWidth="10" />
              <circle
                id="arc"
                cx="150"
                cy="150"
                r="130"
                fill="none"
                stroke={currentColor}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray="816.8"
                strokeDashoffset={arcDashOffset}
                style={{ filter: `drop-shadow(0 0 8px ${currentColor})` }}
              />
            </svg>
            <div className="t">
              <div className="clock">{clockText}</div>
              <div className="sub">{phaseText}</div>
            </div>
          </div>

          {/* Subject Chips */}
          <div className="chips">
            {SUBJECTS.map((s, idx) => (
              <button
                key={s.name}
                className={`chip ${idx === subject ? "on" : ""}`}
                style={{ "--c": s.color } as any}
                onClick={() => {
                  if (isRunning) return showToast("Stop the timer to change subject");
                  setSubject(idx);
                }}
              >
                <i />
                {s.name}
              </button>
            ))}
          </div>

          {/* Action Button */}
          {isRunning ? (
            <button className="go stop" onClick={handleStop}>
              Stop and save
            </button>
          ) : (
            <button className="go" onClick={handleStart}>
              Start studying
            </button>
          )}
        </div>

        {/* Right Stats & Questions */}
        <div className="grid" style={{ alignContent: "start" }}>
          {/* Today Ring Card */}
          <div className="card row">
            <div
              className="mini"
              style={{
                background: `conic-gradient(var(--ink) ${Math.min(totalTodayHours / goalHours, 1) * 360}deg, var(--hi) 0)`,
              }}
            >
              <b>{totalTodayHours.toFixed(1)}h</b>
            </div>
            <div>
              <h3 style={{ margin: 0 }}>Today</h3>
              <div className="sub">
                {totalTodayHours.toFixed(1)} h of {goalHours} h goal
              </div>
            </div>
          </div>

          {/* Questions Counter */}
          <div className="card">
            <h3>Questions today</h3>
            <div className="qb">
              <button
                aria-label="Fewer questions"
                onClick={() => handleUpdateQuestions(questions - 1, -1)}
              >
                −
              </button>
              <input
                type="number"
                className="qb-input"
                aria-label="Questions today"
                min={0}
                max={9999}
                value={questionsInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setQuestionsInput(raw);
                  if (/^\d+$/.test(raw)) {
                    const num = Number(raw);
                    if (!Number.isSafeInteger(num) || num > 9999) return;
                    setQuestions(num);
                    if (questionSaveTimer.current) clearTimeout(questionSaveTimer.current);
                    questionSaveTimer.current = setTimeout(() => {
                      void persistQuestionCount(num, false);
                    }, 400);
                  }
                }}
                onBlur={() => {
                  const num = Math.min(9999, Math.max(0, Number(questionsInput) || 0));
                  setQuestionsInput(String(num));
                  void handleUpdateQuestions(num);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    (e.target as HTMLInputElement).blur();
                  }
                }}
              />
              <span className="sub">/ {qTarget}</span>
              <button
                aria-label="More questions"
                onClick={() => handleUpdateQuestions(questions + 1, 1)}
              >
                +
              </button>
            </div>
            <div className="bar">
              <i style={{ width: `${Math.min((questions / qTarget) * 100, 100)}%` }} />
            </div>
          </div>

          {/* This Week Mini Chart */}
          <div className="card">
            <h3>This week</h3>
            <div className="bars">
              {weekDays.map((d) => {
                const todayKey = getStudyDay();
                const h = d.date === todayKey ? totalTodayHours : d.hours;
                return (
                  <div key={d.day}>
                    <span>{h.toFixed(1)}</span>
                    <i style={{ height: `${Math.min((h / Math.max(goalHours, 1)) * 100, 100)}%` }} />
                    {d.day}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className={`toast ${toastMessage ? "on" : ""}`}>{toastMessage}</div>
    </section>
  );
}
