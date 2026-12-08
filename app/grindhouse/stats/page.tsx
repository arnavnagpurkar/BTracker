"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { useGrindhouse } from "@/components/gh/GrindhouseContext";
import { focSecs, getStudyDay, DEFAULT_SUBJECTS } from "@/lib/gh/rules";
import type { GhSubject } from "@/lib/gh/types";

export default function StatsPage() {
  const { user } = useUser();
  const { profile, setProfile, timerData } = useGrindhouse();

  const username = profile?.username || user?.username || "";
  const [userStats, setUserStats] = useState<any>(null);
  const [questionsToday, setQuestionsToday] = useState<number>(0);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [period, setPeriod] = useState<"d" | "w" | "m">("w");

  useEffect(() => {
    if (!timerData?.running) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [timerData?.running?.id]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 2400);
  };

  useEffect(() => {
    if (!username) return;
    const refreshStats = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      Promise.all([
        fetch(`/api/gh/users/${encodeURIComponent(username)}`).then((r) => (r.ok ? r.json() : null)),
        fetch("/api/gh/questions").then((r) => (r.ok ? r.json() : null)),
      ])
        .then(([uData, qData]) => {
          if (uData) setUserStats(uData);
          if (qData && typeof qData.n === "number") setQuestionsToday(qData.n);
        })
        .catch(() => {});
    };
    refreshStats();
    const interval = window.setInterval(refreshStats, 60_000);
    return () => window.clearInterval(interval);
  }, [username]);

  const statsHidden = Boolean(profile?.statsHidden ?? userStats?.statsHidden);

  const handleToggleStatsVisibility = async (hide: boolean) => {
    if (savingPrivacy) return;
    setSavingPrivacy(true);
    try {
      const res = await fetch("/api/gh/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ statsHidden: hide }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.profile) setProfile(data.profile);
        setUserStats((prev: any) => (prev ? { ...prev, statsHidden: hide } : prev));
        showToast(
          hide
            ? "Your stats are now hidden from other users."
            : "Your stats are now visible to other users."
        );
      } else {
        showToast("Could not update privacy setting");
      }
    } catch {
      showToast("Network error updating privacy");
    } finally {
      setSavingPrivacy(false);
    }
  };

  const subjects: GhSubject[] =
    profile?.subjects && profile.subjects.length > 0 ? profile.subjects : DEFAULT_SUBJECTS;

  const rawBreakdown =
    period === "d"
      ? userStats?.subjectBreakdownDay
      : period === "m"
      ? userStats?.subjectBreakdownMonth
      : userStats?.subjectBreakdown;

  const breakdown: number[] = Array.isArray(rawBreakdown) ? rawBreakdown : new Array(12).fill(0);
  const periodTitle = period === "d" ? "Today" : period === "m" ? "This Month" : "This Week";
  const periodSub = period === "d" ? "today" : period === "m" ? "this month" : "this week";

  const totalSubSec = subjects.reduce((sum, s) => sum + (breakdown[s.id] || 0), 0);
  let chartAngle = 0;
  const chartStops = subjects.map((s) => {
    const seconds = breakdown[s.id] || 0;
    const start = chartAngle;
    chartAngle += totalSubSec > 0 ? (seconds / totalSubSec) * 360 : 0;
    return `${s.color} ${start}deg ${chartAngle}deg`;
  });
  const chartBackground =
    totalSubSec > 0 ? `conic-gradient(${chartStops.join(", ")})` : "var(--hi)";

  const savedWeekDays: Array<{ day: string; date: string; hours: number }> =
    Array.isArray(timerData?.weekDays)
      ? timerData.weekDays
      : [
          { day: "Mon", date: "", hours: 0 },
          { day: "Tue", date: "", hours: 0 },
          { day: "Wed", date: "", hours: 0 },
          { day: "Thu", date: "", hours: 0 },
          { day: "Fri", date: "", hours: 0 },
          { day: "Sat", date: "", hours: 0 },
          { day: "Sun", date: "", hours: 0 },
        ];
  const runningSession = timerData?.running;
  const runningStartedAt = runningSession?.startedAt
    ? new Date(runningSession.startedAt).getTime()
    : Number.NaN;
  const elapsedSeconds = Number.isFinite(runningStartedAt)
    ? Math.max(0, Math.min(18000, Math.floor((now - runningStartedAt) / 1000)))
    : 0;
  const liveFocusSeconds = runningSession
    ? runningSession.mode === "pomo" && runningSession.pomo
      ? focSecs(elapsedSeconds, runningSession.pomo)
      : elapsedSeconds
    : 0;
  const todayStudyDay = getStudyDay();
  const weekDays = savedWeekDays.map((day) =>
    day.date === todayStudyDay
      ? { ...day, hours: day.hours + liveFocusSeconds / 3600 }
      : day
  );
  const goalH = profile?.dailyGoalH ?? 8;
  const qTarget = profile?.qTarget ?? 50;

  return (
    <section className="view on">
      <div className="grid">
        {/* Header & Privacy Card */}
        <div className="card">
          <div className="row" style={{ flexWrap: "wrap", gap: 12 }}>
            <div>
              <h2 style={{ margin: "0 0 4px", fontSize: 22 }}>Personalised Analysis</h2>
              <div className="sub">
                Your study performance, subject balance, and profile privacy controls.
              </div>
            </div>
            <span className="sp" />
            {username && (
              <Link
                href={`/grindhouse/u/${username}`}
                className="ibtn"
                style={{ textDecoration: "none" }}
              >
                View my public profile
              </Link>
            )}
            <Link href="/grindhouse" className="pbtn" style={{ textDecoration: "none" }}>
              Focus Timer
            </Link>
          </div>

          <div
            className="row"
            style={{
              marginTop: 18,
              padding: "12px 14px",
              borderRadius: 12,
              background: "var(--hi)",
              border: "1px solid var(--edge)",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <div>
              <b style={{ display: "block" }}>Profile Stats Visibility</b>
              <span className="sub">
                {statsHidden
                  ? "Hidden — other users see \"Stats are hidden by this user\" when opening your profile."
                  : "Visible — other users can view your study hours, streak, and subject split."}
              </span>
            </div>
            <span className="sp" />
            <div className="seg">
              <div>
                <button
                  className={!statsHidden ? "on" : ""}
                  disabled={savingPrivacy}
                  onClick={() => handleToggleStatsVisibility(false)}
                >
                  Visible
                </button>
                <button
                  className={statsHidden ? "on" : ""}
                  disabled={savingPrivacy}
                  onClick={() => handleToggleStatsVisibility(true)}
                >
                  Hidden
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* KPI Grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 12,
          }}
        >
          <div className="card" style={{ padding: 16 }}>
            <b style={{ fontSize: 24, display: "block" }}>{userStats?.today ?? 0} h</b>
            <span className="sub">Today (goal {goalH} h)</span>
          </div>
          <div className="card" style={{ padding: 16 }}>
            <b style={{ fontSize: 24, display: "block" }}>{userStats?.week ?? 0} h</b>
            <span className="sub">This week</span>
          </div>
          <div className="card" style={{ padding: 16 }}>
            <b style={{ fontSize: 24, display: "block" }}>{userStats?.month ?? 0} h</b>
            <span className="sub">This month</span>
          </div>
          <div className="card" style={{ padding: 16 }}>
            <b style={{ fontSize: 24, display: "block" }}>{userStats?.streak ?? 0} days</b>
            <span className="sub">Current streak</span>
          </div>
          <div className="card" style={{ padding: 16 }}>
            <b style={{ fontSize: 24, display: "block" }}>
              {questionsToday} / {qTarget}
            </b>
            <span className="sub">Questions today</span>
          </div>
          <div className="card" style={{ padding: 16 }}>
            <b style={{ fontSize: 24, display: "block" }}>
              {((userStats?.avgSessionSeconds ?? 0) / 3600).toFixed(1)} h
            </b>
            <span className="sub">Avg session</span>
          </div>
        </div>

        {/* Period Filter Chips */}
        <div className="tabs" style={{ margin: "2px 0 -2px" }}>
          <button
            className={`chip ${period === "d" ? "on" : ""}`}
            onClick={() => setPeriod("d")}
          >
            Today
          </button>
          <button
            className={`chip ${period === "w" ? "on" : ""}`}
            onClick={() => setPeriod("w")}
          >
            This week
          </button>
          <button
            className={`chip ${period === "m" ? "on" : ""}`}
            onClick={() => setPeriod("m")}
          >
            This month
          </button>
        </div>

        {/* Subject Balance + Weekly Trend */}
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Subject Balance ({periodTitle})</h3>
            <div className="grid" style={{ gap: 10 }}>
              {subjects.map((s) => {
                const sec = breakdown[s.id] || 0;
                const pct = totalSubSec > 0 ? Math.round((sec / totalSubSec) * 100) : 0;
                return (
                  <div key={s.id}>
                    <div className="row" style={{ marginBottom: 4 }}>
                      <span style={{ fontWeight: 500 }}>{s.name}</span>
                      <span className="sp" />
                      <span className="sub">
                        {(sec / 3600).toFixed(1)} h ({pct}%)
                      </span>
                    </div>
                    <div className="bar" style={{ marginTop: 0 }}>
                      <i
                        style={{
                          width: `${pct}%`,
                          background: s.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 16px" }}>Subject time distribution ({periodTitle})</h3>
            <div className="subject-chart">
              <div
                className="donut"
                role="img"
                aria-label={`${periodTitle} subject time distribution. ${subjects.map(
                  (s) =>
                    `${s.name}: ${((breakdown[s.id] || 0) / 3600).toFixed(1)} hours`
                ).join(", ")}.`}
                style={{ background: chartBackground }}
              />
              <div className="subject-chart-center" aria-hidden="true">
                <b>{(totalSubSec / 3600).toFixed(1)} h</b>
                <span className="sub">{periodSub}</span>
              </div>
            </div>
            <div className="subject-legend">
              {subjects.map((s) => {
                const seconds = breakdown[s.id] || 0;
                const percent =
                  totalSubSec > 0
                    ? Math.round((seconds / totalSubSec) * 100)
                    : 0;
                return (
                  <div className="subject-legend-row" key={s.id}>
                    <span className="subject-legend-label">
                      <i style={{ background: s.color }} />
                      {s.name}
                    </span>
                    <span className="sub">
                      {(seconds / 3600).toFixed(1)} h · {percent}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>This Week Daily Hours</h3>
            <div className="bars">
              {weekDays.map((d) => (
                <div key={d.day}>
                  <span>{d.hours.toFixed(1)}</span>
                  <i style={{ height: `${Math.min((d.hours / Math.max(goalH, 1)) * 100, 100)}%` }} />
                  {d.day}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={`toast ${toastMessage ? "on" : ""}`}>{toastMessage}</div>
    </section>
  );
}
