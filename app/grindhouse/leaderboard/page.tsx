"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGrindhouse } from "@/components/gh/GrindhouseContext";
import Avatar from "@/components/gh/Avatar";
import { SUBJECT_NAMES } from "@/lib/gh/rules";
import type { LeaderboardRow } from "@/lib/gh/types";

const hh = (s: number, live = false) => `${(s / 3600).toFixed(live ? 2 : 1)} h`;

export default function LeaderboardPage() {
  const router = useRouter();
  const {
    profile,
    leaderboardCache,
    setLeaderboardCache,
    groupData: myGroup,
    setGroupData: setMyGroup,
  } = useGrindhouse();

  const [tab, setTab] = useState<"g" | "grp">("g");
  const [period, setPeriod] = useState<"d" | "w" | "m">("d");
  const [globalRows, setGlobalRows] = useState<LeaderboardRow[]>(leaderboardCache["d"] || []);
  const [prevChampUserId, setPrevChampUserId] = useState<string | null>(null);
  const prevChampCacheRef = React.useRef<Record<string, string | null>>({});
  const [boardUpdatedAt, setBoardUpdatedAt] = useState(() => Date.now());
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [toastMessage, setToastMessage] = useState("");

  // Modals
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [newGroupName, setNewGroupName] = useState("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 2400);
  };

  const fetchGlobalBoard = async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch(`/api/gh/leaderboard?period=${period}`);
      if (res.ok) {
        const data = await res.json();
        const rows = data.rows || [];
        const champId = typeof data.prevChampUserId === "string" ? data.prevChampUserId : null;
        setGlobalRows(rows);
        setPrevChampUserId(champId);
        prevChampCacheRef.current[period] = champId;
        setBoardUpdatedAt(Date.now());
        setLeaderboardCache(period, rows);
      }
    } catch {}
  };

  const fetchGroupsBoard = async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const mineRes = await fetch("/api/gh/groups/mine");
      if (mineRes.ok) {
        const mineData = await mineRes.json();
        setMyGroup(mineData.group);
      }
    } catch {}
  };

  useEffect(() => {
    if (tab === "g") {
      if (leaderboardCache[period]) {
        setGlobalRows(leaderboardCache[period]);
        setPrevChampUserId(prevChampCacheRef.current[period] ?? null);
        setBoardUpdatedAt(Date.now());
      }
      fetchGlobalBoard();
      const interval = setInterval(fetchGlobalBoard, 60000);
      return () => clearInterval(interval);
    } else {
      fetchGroupsBoard();
      const interval = setInterval(fetchGroupsBoard, 60000);
      return () => clearInterval(interval);
    }
  }, [tab, period]);

  useEffect(() => {
    if (!globalRows.some((row) => row.live && row.liveFocus)) return;
    const interval = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [globalRows]);

  const displayedSeconds = (row: LeaderboardRow) =>
    row.seconds +
    (row.live && row.liveFocus
      ? Math.max(0, Math.floor((clockNow - boardUpdatedAt) / 1000))
      : 0);

  const handleNudge = async (targetUsername: string) => {
    try {
      const res = await fetch("/api/gh/nudge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: targetUsername }),
      });
      if (res.ok) {
        showToast(`Nudge sent to @${targetUsername}`);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not send nudge");
      }
    } catch {}
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    try {
      const res = await fetch("/api/gh/groups/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: joinCode.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setMyGroup(data.group);
        setJoinModalOpen(false);
        setJoinCode("");
        showToast(`Joined ${data.group.name}`);
        fetchGroupsBoard();
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Invalid invite code");
      }
    } catch {}
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      const res = await fetch("/api/gh/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newGroupName.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setMyGroup(data.group);
        setCreateModalOpen(false);
        setNewGroupName("");
        showToast(`Group "${data.group.name}" created!`);
        fetchGroupsBoard();
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not create group");
      }
    } catch {}
  };

  const handleLeaveGroup = async () => {
    if (!confirm("Are you sure you want to leave this group?")) return;
    try {
      const res = await fetch("/api/gh/groups/leave", { method: "POST" });
      if (res.ok) {
        setMyGroup(null);
        showToast("You left the group");
        fetchGroupsBoard();
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not leave group");
      }
    } catch {}
  };

  const liveStudyingCount = globalRows.filter((r) => r.live).length;
  return (
    <section className="view on" id="board">
      <div className="card">
        {/* Tab switch & Live count */}
        <div className="row">
          <div className="seg">
            <div>
              <button
                className={tab === "g" ? "on" : ""}
                onClick={() => setTab("g")}
              >
                Global
              </button>
              <button
                className={tab === "grp" ? "on" : ""}
                onClick={() => setTab("grp")}
              >
                Groups
              </button>
            </div>
          </div>
          <span className="sp" />
          <span className="sub">
            <i className="dot" />
            {liveStudyingCount} studying now
          </span>
        </div>

        {/* Period Chips */}
        <div className="tabs">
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

        {/* Global Tab Content */}
        {tab === "g" && (
          <div>
            <div className="lg2">
              {globalRows.length === 0 ? (
                <div className="sub" style={{ padding: 20 }}>
                  No study sessions logged yet in this period. Start studying to claim #1!
                </div>
              ) : (
                globalRows.map((r) => {
                  const isPrevChamp = Boolean(r.userId && prevChampUserId && r.userId === prevChampUserId);
                  const champLabel =
                    period === "d"
                      ? "YESTERDAY #1"
                      : period === "w"
                      ? "LAST WEEK #1"
                      : "LAST MONTH #1";
                  const champTitle =
                    period === "d"
                      ? "Yesterday's #1 Champion"
                      : period === "w"
                      ? "Last Week's #1 Champion"
                      : "Last Month's #1 Champion";
                  const safeDisplayName = r.displayName.replace(/🏆/g, "").trim() || r.username;
                  return (
                  <button
                    key={r.username}
                    className={`lrow ${r.isMe ? "you" : ""}`}
                    onClick={() => router.push(`/grindhouse/u/${r.username}`)}
                  >
                    <span className="rk">{r.rank}</span>
                    <Avatar name={safeDisplayName} imageUrl={r.avatarUrl} hue={r.avatarHue} size={38} fontSize={16} />
                    <div className="nm">
                      {r.live && <i className="dot" />}
                      {safeDisplayName}
                      {isPrevChamp && (
                        <span
                          title={champTitle}
                          aria-label={champTitle}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 7px",
                            borderRadius: 999,
                            fontSize: 10,
                            fontWeight: 700,
                            letterSpacing: "0.04em",
                            color: "#fbbf24",
                            background: "rgba(251, 191, 36, 0.12)",
                            border: "1px solid rgba(251, 191, 36, 0.35)",
                            marginLeft: 6,
                            verticalAlign: "middle",
                            lineHeight: 1.2,
                          }}
                        >
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                            <path d="M4 22h16" />
                            <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                            <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                          </svg>
                          {champLabel}
                        </span>
                      )}
                      {r.isMe ? " (you)" : ""}
                      <small>@{r.username}</small>
                    </div>
                    <span className="hrs">{hh(displayedSeconds(r), r.live)}</span>
                  </button>
                  );
                })
              )}
            </div>

            <p className="sub" style={{ margin: "14px 4px 0" }}>
              Ranked by live timer time. Tap anyone to see their profile.
            </p>
          </div>
        )}

                {/* Groups Tab Content */}
        {tab === "grp" && (
          <div>
            {myGroup ? (
              <div>
                <div className="row" style={{ marginBottom: 12 }}>
                  <div>
                    <b style={{ fontSize: 16 }}>{myGroup.name}</b>
                    <span className="sub" style={{ marginLeft: 8 }}>
                      {myGroup.members?.length || 1} members · your group
                    </span>
                  </div>
                  {myGroup.code && (
                    <span className="sub" style={{ marginLeft: 12 }}>
                      Invite Code: <b>{myGroup.code}</b>
                    </span>
                  )}
                  <span className="sp" />
                  <button
                    className="ibtn"
                    style={{ color: "#f43f5e", borderColor: "rgba(244,63,94,.35)" }}
                    onClick={handleLeaveGroup}
                  >
                    Leave group
                  </button>
                </div>

                <div className="blocks">
                  {[...(myGroup.members || [])]
                    .sort((a: any, b: any) => {
                      if (a.live !== b.live) return a.live ? -1 : 1;
                      const aSec =
                        period === "w"
                          ? (a.weekSeconds ?? a.todaySeconds ?? 0)
                          : period === "m"
                          ? (a.monthSeconds ?? a.todaySeconds ?? 0)
                          : (a.todaySeconds ?? 0);
                      const bSec =
                        period === "w"
                          ? (b.weekSeconds ?? b.todaySeconds ?? 0)
                          : period === "m"
                          ? (b.monthSeconds ?? b.todaySeconds ?? 0)
                          : (b.todaySeconds ?? 0);
                      if (bSec !== aSec) return bSec - aSec;
                      const aIdle = a.idleMinutes ?? Number.MAX_SAFE_INTEGER;
                      const bIdle = b.idleMinutes ?? Number.MAX_SAFE_INTEGER;
                      return aIdle - bIdle;
                    })
                    .map((m: any) => {
                      const isSelf = m.isMe || (profile?.username && m.username === profile.username);
                      const memberSec =
                        period === "w"
                          ? (m.weekSeconds ?? m.todaySeconds ?? 0)
                          : period === "m"
                          ? (m.monthSeconds ?? m.todaySeconds ?? 0)
                          : (m.todaySeconds ?? 0);
                      const periodLabel =
                        period === "w" ? "this week" : period === "m" ? "this month" : "today";
                      return (
                        <div key={m.username} className={`blk ${m.live ? "live" : ""}`}>
                          <div
                            className="row"
                            style={{ cursor: "pointer" }}
                            onClick={() => router.push(`/grindhouse/u/${m.username}`)}
                          >
                            <Avatar name={m.displayName} imageUrl={m.avatarUrl} hue={m.avatarHue} size={36} fontSize={15} />
                            <div className="nm">
                              {m.displayName}
                              {isSelf ? " (you)" : ""}
                              <small>@{m.username}</small>
                            </div>
                          </div>

                          <div className="st">
                            {m.live ? (
                              <>
                                <i className="dot" />
                                Studying {SUBJECT_NAMES[m.subject ?? 0]} · {Math.floor(m.studyingSeconds / 60)} min
                              </>
                            ) : (
                              <>
                                <i className="dot off" />
                                Idle {m.idleMinutes !== null ? `· ${m.idleMinutes} min ago` : "· not started"}
                              </>
                            )}
                          </div>

                          <div className="row">
                            <b>{hh(memberSec)}</b>
                            <span className="sub">{periodLabel}</span>
                            {/* <span className="sp" />
                            {!m.live && !isSelf && (
                              <button
                                className="ibtn"
                                onClick={() => handleNudge(m.username)}
                              >
                                Nudge
                              </button>
                            )} */}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            ) : (
              <div style={{ padding: "16px 0" }}>
                <p className="sub">
                  You’re not in a study group. Groups are private squads of up to 25 members who study together.
                </p>
                <div className="row" style={{ marginTop: 12, gap: 10 }}>
                  <button className="pbtn" onClick={() => setJoinModalOpen(true)}>
                    Join with Invite Code
                  </button>
                  <button className="ibtn" onClick={() => setCreateModalOpen(true)}>
                    Create My Own Group
                  </button>
                </div>
              </div>
            )}

            <p className="sub" style={{ margin: "14px 4px 0" }}>
              Groups are private. Only your own squad and its member status are shown here.
            </p>
          </div>
        )}
      </div>

      {/* Join Group Modal */}
      <dialog open={joinModalOpen}>
        <b style={{ fontSize: 16 }}>Join Study Group</b>
        <div className="sub" style={{ margin: "4px 0 14px" }}>
          Enter the 4-character squad code (e.g. GH-7K2Q) shared by the group admin.
        </div>
        <form onSubmit={handleJoin}>
          <label>
            Invite Code
            <input
              type="text"
              placeholder="GH-XXXX"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              required
            />
          </label>
          <div className="row" style={{ marginTop: 18, justifyContent: "flex-end" }}>
            <button
              type="button"
              className="ibtn"
              onClick={() => setJoinModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="pbtn">
              Join Group
            </button>
          </div>
        </form>
      </dialog>

      {/* Create Group Modal */}
      <dialog open={createModalOpen}>
        <b style={{ fontSize: 16 }}>Create Study Group</b>
        <div className="sub" style={{ margin: "4px 0 14px" }}>
          Pick a squad name for you and your friends (2 to 30 characters).
        </div>
        <form onSubmit={handleCreate}>
          <label>
            Group Name
            <input
              type="text"
              placeholder="e.g. Kota Night Owls"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              minLength={2}
              maxLength={30}
              required
            />
          </label>
          <div className="row" style={{ marginTop: 18, justifyContent: "flex-end" }}>
            <button
              type="button"
              className="ibtn"
              onClick={() => setCreateModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="pbtn">
              Create Group
            </button>
          </div>
        </form>
      </dialog>

      <div className={`toast ${toastMessage ? "on" : ""}`}>{toastMessage}</div>
    </section>
  );
}
