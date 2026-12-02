"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGrindhouse } from "@/components/gh/GrindhouseContext";
import { SUBJECT_NAMES } from "@/lib/gh/rules";
import type { LeaderboardRow } from "@/lib/gh/types";

const hh = (s: number) => `${(s / 3600).toFixed(1)} h`;

export default function LeaderboardPage() {
  const router = useRouter();
  const {
    profile,
    leaderboardCache,
    setLeaderboardCache,
    groupData: myGroup,
    setGroupData: setMyGroup,
    rankingData,
    setRankingData,
  } = useGrindhouse();

  const [tab, setTab] = useState<"g" | "grp">("g");
  const [period, setPeriod] = useState<"d" | "w" | "m">("d");
  const [globalRows, setGlobalRows] = useState<LeaderboardRow[]>(leaderboardCache["d"] || []);
  const [otherGroups, setOtherGroups] = useState<any[]>(rankingData);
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
    try {
      const res = await fetch(`/api/gh/leaderboard?period=${period}`);
      if (res.ok) {
        const data = await res.json();
        const rows = data.rows || [];
        setGlobalRows(rows);
        setLeaderboardCache(period, rows);
      }
    } catch {}
  };

  const fetchGroupsBoard = async () => {
    try {
      const [mineRes, rankRes] = await Promise.all([
        fetch("/api/gh/groups/mine"),
        fetch(`/api/gh/groups/ranking?period=${period}`),
      ]);
      if (mineRes.ok) {
        const mineData = await mineRes.json();
        setMyGroup(mineData.group);
      }
      if (rankRes.ok) {
        const rankData = await rankRes.json();
        const grps = rankData.groups || [];
        setOtherGroups(grps);
        setRankingData(grps);
      }
    } catch {}
  };

  useEffect(() => {
    if (tab === "g") {
      if (leaderboardCache[period]) {
        setGlobalRows(leaderboardCache[period]);
      }
      fetchGlobalBoard();
      const interval = setInterval(fetchGlobalBoard, 30000);
      return () => clearInterval(interval);
    } else {
      fetchGroupsBoard();
      const interval = setInterval(fetchGroupsBoard, 30000);
      return () => clearInterval(interval);
    }
  }, [tab, period]);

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
                globalRows.map((r) => (
                  <button
                    key={r.username}
                    className={`lrow ${r.isMe ? "you" : ""}`}
                    onClick={() => router.push(`/grindhouse/u/${r.username}`)}
                  >
                    <span className="rk">{r.rank}</span>
                    <span
                      className="av"
                      style={{
                        width: 38,
                        height: 38,
                        fontSize: 16,
                        background: r.avatarUrl ? "transparent" : `hsl(${r.avatarHue} 50% 36%)`,
                        overflow: "hidden",
                      }}
                    >
                      {r.avatarUrl ? (
                        <img
                          src={r.avatarUrl}
                          alt={r.displayName}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        r.displayName[0]?.toUpperCase()
                      )}
                    </span>
                    <div className="nm">
                      {r.live && <i className="dot" />}
                      {r.displayName}
                      {r.isMe ? " (you)" : ""}
                      <small>@{r.username}</small>
                    </div>
                    <span className="hrs">{hh(r.seconds)}</span>
                  </button>
                ))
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
                  {myGroup.members?.map((m: any) => {
                    const isSelf = m.isMe || (profile?.username && m.username === profile.username);
                    return (
                    <div key={m.username} className={`blk ${m.live ? "live" : ""}`}>
                      <div
                        className="row"
                        style={{ cursor: "pointer" }}
                        onClick={() => router.push(`/grindhouse/u/${m.username}`)}
                      >
                        <span
                          className="av"
                          style={{
                            width: 36,
                            height: 36,
                            fontSize: 15,
                            background: m.avatarUrl ? "transparent" : `hsl(${m.avatarHue} 50% 36%)`,
                            overflow: "hidden",
                          }}
                        >
                          {m.avatarUrl ? (
                            <img
                              src={m.avatarUrl}
                              alt={m.displayName}
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            />
                          ) : (
                            m.displayName[0]?.toUpperCase()
                          )}
                        </span>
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
                        <b>{hh(m.todaySeconds || 0)}</b>
                        <span className="sub">today</span>
                        <span className="sp" />
                        {!m.live && !isSelf && (
                          <button
                            className="ibtn"
                            onClick={() => handleNudge(m.username)}
                          >
                            Nudge
                          </button>
                        )}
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

            {/* Other Groups Ranking List */}
            <div className="row" style={{ margin: "26px 0 10px" }}>
              <b style={{ fontSize: 16 }}>Other groups today</b>
            </div>

            <div className="glist">
              {otherGroups.length === 0 ? (
                <div className="sub">No other groups found.</div>
              ) : (
                otherGroups.map((g, idx) => (
                  <div key={g.name} className="lrow">
                    <span className="rk">{idx + 1}</span>
                    <div className="nm">
                      {g.name}
                      <small>{g.members} members</small>
                    </div>
                    <span className="hrs">{hh(g.seconds)}</span>
                  </div>
                ))
              )}
            </div>

            <p className="sub" style={{ margin: "14px 4px 0" }}>
              Groups are private. You can only see the member status breakdown in your own squad.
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
