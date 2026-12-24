"use client";

import React, { useState, useEffect, useRef } from "react";
import { useGrindhouse } from "@/components/gh/GrindhouseContext";
import {
  DEFAULT_POMO_CONFIG,
  DEFAULT_SUBJECTS,
  MAX_SUBJECTS,
  phases,
  pst,
  focSecs,
  getStudyDay,
} from "@/lib/gh/rules";
import type { PomoConfig, GhSubject } from "@/lib/gh/types";

const SUBJECT_COLOR_PRESETS = [
  "#f43f5e",
  "#f59e0b",
  "#3b82f6",
  "#8b5cf6",
  "#10b981",
  "#06b6d4",
  "#ec4899",
  "#ef4444",
  "#84cc16",
  "#f97316",
  "#6366f1",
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
  const { profile, setProfile, timerData, setTimerData, setIsStudying, refreshTimer } = useGrindhouse();

  const subjects: GhSubject[] =
    profile?.subjects && profile.subjects.length > 0 ? profile.subjects : DEFAULT_SUBJECTS;

  const [subject, setSubject] = useState(timerData?.running?.subject ?? 0);
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<number | null>(null);
  const [modalSubjectName, setModalSubjectName] = useState("");
  const [modalSubjectColor, setModalSubjectColor] = useState("#f43f5e");
  const [savingSubjects, setSavingSubjects] = useState(false);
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
  const lastConfirmedQuestionsRef = useRef<number | null>(null);
  const pendingQuestionCountRef = useRef<number | null>(null);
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
        lastConfirmedQuestionsRef.current = val;
        setQuestions(val);
        setQuestionsInput(String(val));
      }
    } catch {
      if (showError && requestSequence === questionSaveSequence.current) {
        showToast("Network error loading question count.");
      }
    }
  };

  const persistQuestionCount = (count: number, syncInput = true, keepalive = false) => {
    if (lastConfirmedQuestionsRef.current === count) {
      pendingQuestionCountRef.current = null;
      return Promise.resolve();
    }
    const sequence = ++questionSaveSequence.current;
    questionSavePending.current = true;
    pendingQuestionCountRef.current = null;
    const write = questionSaveQueue.current
      .then(async () => {
        const res = await fetch("/api/gh/questions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ n: count }),
          keepalive,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Could not save question count.");
        }
        if (typeof data.n === "number") {
          lastConfirmedQuestionsRef.current = data.n;
          if (sequence === questionSaveSequence.current) {
            setQuestions(data.n);
            if (syncInput) setQuestionsInput(String(data.n));
          }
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

  const flushPendingQuestions = (keepalive = false) => {
    if (questionSaveTimer.current) {
      clearTimeout(questionSaveTimer.current);
      questionSaveTimer.current = null;
    }
    const pendingVal = pendingQuestionCountRef.current;
    if (pendingVal !== null && pendingVal !== lastConfirmedQuestionsRef.current) {
      void persistQuestionCount(pendingVal, false, keepalive);
    }
  };

  const handleUpdateQuestions = (newCount: number) => {
    const val = Math.min(9999, Math.max(0, Math.floor(newCount)));
    setQuestions(val);
    setQuestionsInput(String(val));
    pendingQuestionCountRef.current = val;
    if (questionSaveTimer.current) clearTimeout(questionSaveTimer.current);
    if (val === lastConfirmedQuestionsRef.current) {
      pendingQuestionCountRef.current = null;
      return;
    }
    questionSaveTimer.current = setTimeout(() => {
      questionSaveTimer.current = null;
      void persistQuestionCount(val, false);
    }, 1500);
  };

  useEffect(() => {
    fetchQuestions();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        flushPendingQuestions(true);
      } else if (document.visibilityState === "visible") {
        refreshTimer();
        if (!questionSaveTimer.current && !questionSavePending.current) {
          fetchQuestions(false);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      flushPendingQuestions(true);
    };
  }, [refreshTimer]);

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
          refreshTimer();
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isRunning, refreshTimer]);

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

  const activeSubjectObj =
    subjects.find((s) => s.id === subject) ?? subjects[0] ?? DEFAULT_SUBJECTS[0];
  const currentSubjectName = activeSubjectObj.name;
  const currentColor = activeSubjectObj.color;

  useEffect(() => {
    if (!subjects.some((s) => s.id === subject) && subjects.length > 0) {
      setSubject(subjects[0].id);
    }
  }, [subjects, subject]);

  const openAddSubjectModal = () => {
    if (isRunning) return showToast("Stop the timer to edit subjects");
    if (subjects.length >= MAX_SUBJECTS) {
      return showToast(`Maximum ${MAX_SUBJECTS} subjects allowed`);
    }
    setEditingSubjectId(null);
    setModalSubjectName("");
    setModalSubjectColor(SUBJECT_COLOR_PRESETS[subjects.length % SUBJECT_COLOR_PRESETS.length]);
    setSubjectModalOpen(true);
  };

  const openEditSubjectModal = (s: GhSubject) => {
    if (isRunning) return showToast("Stop the timer to edit subjects");
    setEditingSubjectId(s.id);
    setModalSubjectName(s.name);
    setModalSubjectColor(s.color);
    setSubjectModalOpen(true);
  };

  const persistSubjects = async (nextSubjects: GhSubject[], nextSelectedId?: number) => {
    setSavingSubjects(true);
    try {
      const res = await fetch("/api/gh/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subjects: nextSubjects }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.profile) setProfile(data.profile);
        if (nextSelectedId !== undefined) setSubject(nextSelectedId);
        setSubjectModalOpen(false);
        showToast("Subjects updated");
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not save subjects");
      }
    } catch {
      showToast("Network error saving subjects");
    } finally {
      setSavingSubjects(false);
    }
  };

  const handleSaveSubjectModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = modalSubjectName.trim();
    if (!trimmed) {
      return showToast("Enter a subject name");
    }
    if (editingSubjectId !== null) {
      const next = subjects.map((s) =>
        s.id === editingSubjectId ? { ...s, name: trimmed, color: modalSubjectColor } : s
      );
      await persistSubjects(next);
    } else {
      let nextId = -1;
      for (let i = 0; i < MAX_SUBJECTS; i++) {
        if (!subjects.some((s) => s.id === i)) {
          nextId = i;
          break;
        }
      }
      if (nextId === -1) {
        return showToast(`Maximum ${MAX_SUBJECTS} subjects allowed`);
      }
      const next = [...subjects, { id: nextId, name: trimmed, color: modalSubjectColor }];
      await persistSubjects(next, nextId);
    }
  };

  const handleRemoveSubject = async () => {
    if (editingSubjectId === null || subjects.length <= 1) return;
    const next = subjects.filter((s) => s.id !== editingSubjectId);
    const nextSelected = subject === editingSubjectId ? next[0]?.id : subject;
    await persistSubjects(next, nextSelected);
  };

  const handleStart = async () => {
    try {
      const res = await fetch("/api/gh/timer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "start",
          subject: activeSubjectObj.id,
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
        showToast(`Started studying ${currentSubjectName}`);
      } else {
        const err = await res.json().catch(() => ({}));
        if (res.status === 409 || err.code === "already_running") {
          await refreshTimer();
        }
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
          showToast(`Saved ${fmt(data.seconds)} of ${currentSubjectName}`);
        }
        setElapsed(0);
        refreshTimer();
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
    phaseText = isRunning ? `Studying ${currentSubjectName}` : "Ready";
  }

  const liveFocusSeconds =
    mode === "pomo" ? focSecs(elapsed, pomoCfg) : elapsed;
  const currentTotalTodaySeconds = todaySeconds + (isRunning ? liveFocusSeconds : 0);
  const totalTodayHours = currentTotalTodaySeconds / 3600;

  // Arc stroke offset (816.8 is 2 * PI * 130)
  const arcDashOffset = 816.8 * (1 - (isRunning ? arcFraction : 0));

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
          <div className="chips" style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
            {subjects.map((s) => {
              const isSelected = s.id === activeSubjectObj.id;
              return (
                <div
                  key={s.id}
                  className={`chip ${isSelected ? "on" : ""}`}
                  style={{ "--c": s.color, padding: "6px 10px 6px 14px" } as any}
                  onClick={() => {
                    if (isRunning) return showToast("Stop the timer to change subject");
                    setSubject(s.id);
                  }}
                >
                  <i />
                  <span>{s.name}</span>
                  {!isRunning && (
                    <button
                      type="button"
                      aria-label={`Edit ${s.name}`}
                      title={`Edit ${s.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditSubjectModal(s);
                      }}
                      style={{
                        background: "none",
                        border: 0,
                        padding: "0 2px",
                        marginLeft: 2,
                        cursor: "pointer",
                        opacity: 0.65,
                        fontSize: 12,
                        lineHeight: 1,
                        color: "inherit",
                      }}
                    >
                      ✎
                    </button>
                  )}
                </div>
              );
            })}
            {!isRunning && subjects.length < MAX_SUBJECTS && (
              <button
                type="button"
                className="chip"
                onClick={openAddSubjectModal}
                aria-label="Add subject"
              >
                + Add
              </button>
            )}
          </div>

          {/* Action Button */}
          {isRunning ? (
            <button className="go stop" onClick={handleStop}>
              Stop and save
            </button>
          ) : (
            <button
              className="go"
              onClick={handleStart}
              style={{
                background: currentColor,
                color: "#ffffff",
                boxShadow: `0 10px 26px -10px ${currentColor}`,
              }}
            >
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
                onClick={() => handleUpdateQuestions(questions - 1)}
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
                    handleUpdateQuestions(num);
                  }
                }}
                onBlur={() => {
                  const num = Math.min(9999, Math.max(0, Number(questionsInput) || 0));
                  handleUpdateQuestions(num);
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
                onClick={() => handleUpdateQuestions(questions + 1)}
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

      {/* Add / Edit Subject Modal */}
      {subjectModalOpen && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSubjectModalOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(0, 0, 0, 0.6)",
            backdropFilter: "blur(6px)",
            WebkitBackdropFilter: "blur(6px)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <form
            onSubmit={handleSaveSubjectModal}
            style={{
              width: "min(420px, 92vw)",
              borderRadius: 18,
              padding: 22,
              background: "var(--bg)",
              border: "1px solid var(--edge)",
              boxShadow: "0 24px 80px rgba(0, 0, 0, 0.55)",
              color: "var(--ink)",
            }}
          >
            <b style={{ fontSize: 16 }}>
              {editingSubjectId !== null ? "Edit subject" : "Add subject"}
            </b>
            <div className="sub" style={{ margin: "4px 0 14px" }}>
              Customize your study category name and accent color.
            </div>

            <label style={{ fontSize: 12, color: "var(--mute)", display: "flex", flexDirection: "column", gap: 4 }}>
              Subject name
              <input
                type="text"
                placeholder="e.g. Organic Chemistry"
                value={modalSubjectName}
                onChange={(e) => setModalSubjectName(e.target.value)}
                maxLength={30}
                autoFocus
                required
              />
            </label>

            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, color: "var(--mute)", marginBottom: 8 }}>Color</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                {SUBJECT_COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Select color ${c}`}
                    onClick={() => setModalSubjectColor(c)}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      background: c,
                      border:
                        modalSubjectColor.toLowerCase() === c.toLowerCase()
                          ? "2px solid var(--ink)"
                          : "2px solid transparent",
                      boxShadow:
                        modalSubjectColor.toLowerCase() === c.toLowerCase()
                          ? `0 0 0 2px var(--bg), 0 0 0 4px ${c}`
                          : "none",
                      cursor: "pointer",
                      padding: 0,
                    }}
                  />
                ))}
                <label
                  title="Custom color"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    fontSize: 12,
                    color: "var(--mute)",
                  }}
                >
                  <input
                    type="color"
                    value={modalSubjectColor}
                    onChange={(e) => setModalSubjectColor(e.target.value)}
                    style={{
                      width: 28,
                      height: 28,
                      padding: 0,
                      border: "1px solid var(--edge)",
                      borderRadius: 8,
                      background: "none",
                      cursor: "pointer",
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="row" style={{ marginTop: 20, gap: 8 }}>
              {editingSubjectId !== null && subjects.length > 1 && (
                <button
                  type="button"
                  className="ibtn"
                  style={{ color: "#f43f5e", borderColor: "rgba(244,63,94,.35)" }}
                  disabled={savingSubjects}
                  onClick={handleRemoveSubject}
                >
                  Remove
                </button>
              )}
              <span className="sp" />
              <button
                type="button"
                className="ibtn"
                onClick={() => setSubjectModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="pbtn" disabled={savingSubjects}>
                {savingSubjects ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className={`toast ${toastMessage ? "on" : ""}`}>{toastMessage}</div>
    </section>
  );
}