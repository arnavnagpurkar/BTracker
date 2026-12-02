"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useUser, useClerk, UserButton } from "@clerk/nextjs";
import { dark } from "@clerk/ui/themes";
import { useGrindhouse } from "@/components/gh/GrindhouseContext";
import { getStudyDay } from "@/lib/gh/rules";
import type { GhProfile, GhNotice } from "@/lib/gh/types";

interface ShellProps {
  children: React.ReactNode;
}

const EXAMS = [
  { key: "jee-main-2027-jan", label: "JEE Main 2027 (January)", date: "2027-01-21" },
  { key: "jee-main-2027-apr", label: "JEE Main 2027 (April)", date: "2027-04-01" },
  { key: "jee-adv-2027", label: "JEE Advanced 2027", date: "2027-05-17" },
  { key: "jee-main-2028-jan", label: "JEE Main 2028 (January)", date: "2028-01-21" },
  { key: "jee-main-2028-apr", label: "JEE Main 2028 (April)", date: "2028-04-01" },
  { key: "jee-adv-2028", label: "JEE Advanced 2028", date: "2028-05-14" },
  { key: "custom", label: "Custom date", date: "2027-01-21" },
];

const QUOTES = [
  { text: "Showing up tired still counts. Do it again tomorrow.", by: "" },
  { text: "We are what we repeatedly do.", by: "Will Durant" },
  { text: "The rank you want is built in the hours nobody sees.", by: "" },
  { text: "It always seems impossible until it’s done.", by: "Nelson Mandela" },
  { text: "One more chapter beats one more excuse.", by: "" },
  { text: "Small disciplines repeated with consistency every day lead to great achievements.", by: "John C. Maxwell" },
  { text: "Action is the foundational key to all success.", by: "Pablo Picasso" },
  { text: "Discipline is choosing between what you want now and what you want most.", by: "Abraham Lincoln" },
  { text: "Don’t watch the clock; do what it does. Keep going.", by: "Sam Levenson" },
  { text: "Success is the sum of small efforts, repeated day in and day out.", by: "Robert Collier" },
  { text: "Hard work beats talent when talent doesn’t work hard.", by: "Tim Notke" },
  { text: "Every mock test you analyze today saves five marks on exam day.", by: "" },
  { text: "Focus on the process, and the percentile will follow.", by: "" },
  { text: "Pain is temporary. AIR is forever.", by: "" },
];

export default function GrindhouseShell({ children }: ShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useUser();
  useClerk();

  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState("");

  // Dialogs
  const [targetDialogOpen, setTargetDialogOpen] = useState(false);

  // Goals & target form
  const [examKey, setExamKey] = useState("jee-main-2027-jan");
  const [examDate, setExamDate] = useState("2027-01-21");
  const [dailyGoalH, setDailyGoalH] = useState(8);
  const [qTarget, setQTarget] = useState(50);

  // Shared state from GrindhouseContext (zero duplicate polling)
  const {
    profile,
    setProfile,
    notices,
    dismissNotice,
    groupData: group,
    setGroupData: setGroup,
    isStudying,
    setIsStudying,
  } = useGrindhouse();
  const [messages, setMessages] = useState<any[]>([]);
  const [messageInput, setMessageInput] = useState("");
  const [inviteInput, setInviteInput] = useState("");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [createGroupNameInput, setCreateGroupNameInput] = useState("");
  const [showCreateGroup, setShowCreateGroup] = useState(false);

  // Quote rotates automatically every day (IST study day)
  const studyDayStr = getStudyDay();
  const dayNumber = Math.floor(new Date(`${studyDayStr}T00:00:00.000Z`).getTime() / 864e5);
  const quote = QUOTES[Math.abs(dayNumber) % QUOTES.length];

  // Days to exam calculation
  const targetDateObj = new Date(examDate + "T00:00:00");
  const daysToExam = Math.max(0, Math.ceil((targetDateObj.getTime() - Date.now()) / 864e5));
  const daysColor = daysToExam > 100 ? "#22c55e" : daysToExam > 30 ? "#f59e0b" : "#ef4444";

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 2400);
  };

  // Initialize theme from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("gh-theme") as "dark" | "light" | null;
      const initial = saved === "light" ? "light" : "dark";
      setTheme(initial);
      document.documentElement.dataset.theme = initial;
    } catch {}
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("gh-theme", next);
    } catch {}
  };

  // Sync goal form fields whenever context profile updates
  useEffect(() => {
    if (profile) {
      setExamKey(profile.examKey || "jee-main-2027-jan");
      setExamDate(profile.examDate || "2027-01-21");
      setDailyGoalH(profile.dailyGoalH || 8);
      setQTarget(profile.qTarget || 50);
    }
  }, [profile]);

  // Immediately close chat if timer starts
  useEffect(() => {
    if (isStudying && chatOpen) {
      setChatOpen(false);
    }
  }, [isStudying, chatOpen]);

  // Fetch group & chat messages
  const fetchGroupData = async () => {
    try {
      const gRes = await fetch("/api/gh/groups/mine");
      if (gRes.ok) {
        const gData = await gRes.json();
        setGroup(gData.group);
      }
    } catch {}
  };

  const fetchChatMessages = async () => {
    if (!chatOpen || isStudying) return;
    try {
      const cRes = await fetch("/api/gh/chat");
      if (cRes.ok) {
        const cData = await cRes.json();
        setMessages(cData.messages || []);
      }
    } catch {}
  };

  useEffect(() => {
    fetchGroupData();
  }, [chatOpen, pathname]);

  useEffect(() => {
    if (chatOpen && !isStudying) {
      fetchChatMessages();
      const interval = setInterval(fetchChatMessages, 4000);
      return () => clearInterval(interval);
    }
  }, [chatOpen, isStudying]);

  const handleDismissNotice = async (id: string | number) => {
    try {
      await fetch("/api/gh/notices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [id] }),
      });
      dismissNotice(id);
    } catch {}
  };

  const handleSaveTarget = async () => {
    try {
      const res = await fetch("/api/gh/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          examKey,
          examDate,
          dailyGoalH,
          qTarget,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setProfile(data.profile);
        setTargetDialogOpen(false);
        showToast("Target and goals saved");
      }
    } catch {}
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim()) return;
    const bodyText = messageInput.trim();
    setMessageInput("");
    try {
      const res = await fetch("/api/gh/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: bodyText }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages((prev) => [...prev, data.message]);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not send message");
      }
    } catch {}
  };

  const handleToggleReaction = async (messageId: string | number, emoji: string) => {
    try {
      const res = await fetch(`/api/gh/chat/${messageId}/react`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ emoji }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reactions: data.reactions } : m))
        );
      }
    } catch {}
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    const target = inviteInput.trim().toLowerCase();
    setInviteInput("");
    try {
      const res = await fetch("/api/gh/groups/invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: target }),
      });
      if (res.ok) {
        showToast(`Invite sent to @${target}`);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not invite user");
      }
    } catch {}
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    try {
      const res = await fetch("/api/gh/groups/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: joinCodeInput.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setGroup(data.group);
        setJoinCodeInput("");
        showToast(`Joined ${data.group.name}`);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not join group");
      }
    } catch {}
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createGroupNameInput.trim()) return;
    try {
      const res = await fetch("/api/gh/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: createGroupNameInput.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setGroup(data.group);
        setCreateGroupNameInput("");
        setShowCreateGroup(false);
        showToast(`Group "${data.group.name}" created!`);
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
        setGroup(null);
        showToast("You left the group");
      }
    } catch {}
  };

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

  const handleOpenChat = () => {
    if (isStudying) {
      showToast("Chat can't open while you're studying. Stop the timer first.");
      return;
    }
    setChatOpen(!chatOpen);
  };

  const userButtonRef = useRef<HTMLDivElement>(null);

  const handleMeClick = (e: React.MouseEvent) => {
    // If clicked anywhere in .me (like name or handle), forward click to UserButton trigger
    const btn = userButtonRef.current?.querySelector("button");
    if (btn && !btn.contains(e.target as Node)) {
      btn.click();
    }
  };

  // If on welcome onboarding page, don't show full dashboard shell
  if (pathname === "/grindhouse/welcome") {
    return <div className="gh-app">{children}</div>;
  }

  const avatarHue = profile?.avatarHue ?? 35;
  const displayName = profile?.displayName ?? user?.firstName ?? "You";
  const username = profile?.username ?? user?.username ?? "you";

  const lightClerkAppearance = {
    variables: {
      colorBackground: "#ffffff",
      colorNeutral: "#0f1220",
      colorPrimary: "#0f1220",
      colorPrimaryForeground: "#ffffff",
      colorForeground: "#0f1220",
      colorMutedForeground: "#5f6b85",
      colorInputForeground: "#0f1220",
      colorInput: "#f3f6fd",
    },
  };

  const clerkAppearance =
    theme === "dark"
      ? { theme: dark, elements: { avatarBox: { width: 38, height: 38 } } }
      : { ...lightClerkAppearance, elements: { avatarBox: { width: 38, height: 38 } } };

  const clerkProfileAppearance = theme === "dark" ? { theme: dark } : lightClerkAppearance;

  return (
    <div className={`gh-app ${sidebarOpen ? "sidebar-open" : ""} ${chatOpen ? "chat-open" : ""}`}>
      {/* Left Sidebar Rail */}
      <aside className="rail glass">
        <Link href="/grindhouse" prefetch={true} className="brand" aria-label="Grindhouse home">
          <svg className="logo" viewBox="0 0 36 36" aria-hidden="true">
            <defs>
              <linearGradient id="lgrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f43f5e" />
                <stop offset="1" stopColor="#f59e0b" />
              </linearGradient>
            </defs>
            <rect width="36" height="36" rx="11" fill="url(#lgrad)" />
            <path
              d="M8.5 17.5 18 9l9.5 8.5V27a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1z"
              fill="none"
              stroke="#fff"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M18 25.5c-2.3 0-3.7-1.5-3.7-3.3 0-1.7 1.3-2.5 2-3.8.3 1 1 1.4 1.5 1.2.6-1.1.5-2.4-.1-3.6 2.7 1.2 4 3.5 4 5.7 0 1.9-1.4 3.8-3.7 3.8z"
              fill="#fff"
            />
          </svg>
          <span className="wm">Grindhouse</span>
        </Link>

        <button
          className="rb"
          id="tg"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        >
          <svg viewBox="0 0 24 24">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>{sidebarOpen ? "Collapse" : "Expand"}</span>
        </button>

        <Link
          href="/grindhouse"
          prefetch={true}
          className={`rb ${pathname === "/grindhouse" ? "on" : ""}`}
          aria-label="Focus"
        >
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="13" r="8" />
            <path d="M12 9v4l2 2M9 2h6" />
          </svg>
          <span>Focus</span>
        </Link>

        <Link
          href="/grindhouse/leaderboard"
          prefetch={true}
          className={`rb ${pathname === "/grindhouse/leaderboard" ? "on" : ""}`}
          aria-label="Leaderboard"
        >
          <svg viewBox="0 0 24 24">
            <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
          </svg>
          <span>Board</span>
        </Link>

        <Link
          href="/grindhouse/stats"
          prefetch={true}
          className={`rb ${pathname === "/grindhouse/stats" ? "on" : ""}`}
          aria-label="Analysis & Privacy"
        >
          <svg viewBox="0 0 24 24">
            <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
          </svg>
          <span>Analysis</span>
        </Link>

        <button
          className={`rb ${chatOpen ? "on" : ""}`}
          onClick={handleOpenChat}
          aria-label="Group chat"
        >
          <svg viewBox="0 0 24 24">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
          </svg>
          <span>Chat</span>
        </button>

        <button
          className="rb"
          id="sbtn"
          onClick={() => setTargetDialogOpen(true)}
          aria-label="Target and goals"
        >
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="4.5" />
            <circle cx="12" cy="12" r=".8" />
          </svg>
          <span>Target</span>
        </button>

        <button className="rb" id="thm" onClick={toggleTheme} aria-label="Switch light or dark">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" />
          </svg>
          <span>Theme</span>
        </button>

        <div className="sp" />

        <div
          className="me"
          onClick={handleMeClick}
          title="Your account"
          aria-label="Your account"
          style={{ cursor: "pointer" }}
        >
          <span className="ava" ref={userButtonRef} style={{ position: "relative" }}>
            <UserButton
              appearance={clerkAppearance}
              userProfileProps={{ appearance: clerkProfileAppearance }}
            >
              <UserButton.MenuItems>
                <UserButton.Link
                  label="My Profile (Public View)"
                  labelIcon={<span aria-hidden="true">👤</span>}
                  href={`/grindhouse/u/${username}`}
                />
                <UserButton.Link
                  label="Analysis & Privacy"
                  labelIcon={<span aria-hidden="true">📊</span>}
                  href="/grindhouse/stats"
                />
              </UserButton.MenuItems>
            </UserButton>
            {isStudying && (
              <i
                className="dot"
                style={{
                  position: "absolute",
                  right: -1,
                  bottom: -1,
                  margin: 0,
                  border: "2px solid var(--bg)",
                  pointerEvents: "none",
                  zIndex: 10,
                }}
              />
            )}
          </span>
          <span className="mt">
            <b>{displayName}</b>
            <small>@{username}</small>
          </span>
        </div>
      </aside>

      {/* Right Docked Chat Panel */}
      <aside className={`chatp glass ${chatOpen ? "on" : ""}`} aria-label="Group chat">
        {isStudying ? (
          <div>
            <div className="row">
              <b>Chat Locked</b>
              <span className="sp" />
              <button className="ibtn" onClick={() => setChatOpen(false)}>
                ✕
              </button>
            </div>
            <p className="sub" style={{ marginTop: 20 }}>
              Chat can&apos;t open while you&apos;re studying. Stop the timer first to chat with your group.
            </p>
          </div>
        ) : group ? (
          <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, overflow: "hidden" }}>
            <div className="row" style={{ flexShrink: 0 }}>
              <b>{group.name}</b>
              <span className="sp" />
              <span className="sub">{group.members?.length || 1} / 25</span>
              <button className="ibtn" onClick={() => setChatOpen(false)} aria-label="Close chat">
                ✕
              </button>
            </div>

            {/* Members status bar */}
            <div className="mem">
              {group.members?.map((m: any) => {
                const isSelf = m.isMe || m.username === username;
                return (
                  <div key={m.username} className="mr">
                    <span
                      className="av"
                      style={{
                        width: 28,
                        height: 28,
                        fontSize: 12,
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
                      {m.live && <i className="dot" />}
                      {m.displayName}
                      {isSelf ? " (you)" : ""}
                      <small>@{m.username}</small>
                    </div>
                    {!m.live && !isSelf && (
                      <button
                        className="ibtn"
                        style={{ fontSize: 11, padding: "2px 8px" }}
                        onClick={() => handleNudge(m.username)}
                      >
                        Nudge
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Chat messages */}
            <div className="chat-messages">
              {messages.length === 0 ? (
                <div className="sub" style={{ textAlign: "center", marginTop: 40 }}>
                  No messages yet. Say hello to your squad!
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.username === username;
                  return (
                    <div key={msg.id} className={`msg ${isMine ? "mine" : ""}`}>
                      <small>{msg.displayName}</small>
                      <div>{msg.body}</div>
                      <div className="msg-reactions">
                        <button
                          className="rx-btn"
                          onClick={() => handleToggleReaction(msg.id, "❤️")}
                        >
                          ❤️ {msg.reactions?.find((r: any) => r.emoji === "❤️")?.count || 0}
                        </button>
                        <button
                          className="rx-btn"
                          onClick={() => handleToggleReaction(msg.id, "🔥")}
                        >
                          🔥 {msg.reactions?.find((r: any) => r.emoji === "🔥")?.count || 0}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Send input */}
            <form className="send" onSubmit={handleSendMessage}>
              <input
                type="text"
                placeholder="Message the group"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                maxLength={500}
              />
              <button type="submit" className="pbtn">
                Send
              </button>
            </form>

            {/* Admin or Leave section */}
            <div style={{ marginTop: 12, borderTop: "1px solid var(--edge)", paddingTop: 10 }}>
              <div className="row">
                {group.isAdmin && group.code && (
                  <div>
                    <div className="sub">Invite code</div>
                    <b>{group.code}</b>
                  </div>
                )}
                <span className="sp" />
                <button className="ibtn" onClick={handleLeaveGroup}>
                  Leave
                </button>
              </div>

              {group.isAdmin && (
                <form className="send" onSubmit={handleInviteUser} style={{ marginTop: 8 }}>
                  <input
                    type="text"
                    placeholder="Invite @username"
                    value={inviteInput}
                    onChange={(e) => setInviteInput(e.target.value)}
                  />
                  <button type="submit" className="pbtn">
                    Invite
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="row">
              <b>Study Groups</b>
              <span className="sp" />
              <button className="ibtn" onClick={() => setChatOpen(false)}>
                ✕
              </button>
            </div>
            <p className="sub" style={{ marginTop: 10 }}>
              Groups are optional and limited to 25 members. Join an existing squad with an invite code or create your own.
            </p>

            <form className="send" onSubmit={handleJoinGroup}>
              <input
                type="text"
                placeholder="Invite code (e.g. GH-7K2Q)"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
              />
              <button type="submit" className="pbtn">
                Join
              </button>
            </form>

            <div style={{ margin: "16px 0", textAlign: "center" }} className="sub">
              — OR —
            </div>

            {showCreateGroup ? (
              <form onSubmit={handleCreateGroup} className="grid" style={{ gap: 8 }}>
                <input
                  type="text"
                  placeholder="Group name (2-30 characters)"
                  value={createGroupNameInput}
                  onChange={(e) => setCreateGroupNameInput(e.target.value)}
                  minLength={2}
                  maxLength={30}
                />
                <div className="row">
                  <button type="submit" className="pbtn">
                    Create
                  </button>
                  <button
                    type="button"
                    className="ibtn"
                    onClick={() => setShowCreateGroup(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button className="ibtn" onClick={() => setShowCreateGroup(true)}>
                Create my own group
              </button>
            )}
          </div>
        )}
      </aside>

      {/* Main View Area */}
      <main>
        {/* Top bar with Quote & Exam Countdown */}
        <div className="top">
          <div className="quote glass">
            <span>“{quote.text}”</span>
            {quote.by && <small>— {quote.by}</small>}
          </div>

          <button
            className="cd"
            onClick={() => setTargetDialogOpen(true)}
            aria-label="Exam countdown"
          >
            <b style={{ color: daysColor }}>{daysToExam} days</b>
            <span>
              {EXAMS.find((e) => e.key === examKey)?.label || "Target Exam"}
            </span>
          </button>
        </div>

        {/* Unseen Notices Banner */}
        {notices.map((n) => (
          <div key={n.id} className="notice-banner">
            <div>
              <b>Notice:</b> {n.body}
            </div>
            <button className="ibtn" onClick={() => handleDismissNotice(n.id)}>
              Got it
            </button>
          </div>
        ))}

        {children}
      </main>

      {/* Target & Goals Dialog */}
      <dialog open={targetDialogOpen}>
        <b style={{ fontSize: 16 }}>Target &amp; goals</b>
        <div className="sub" style={{ margin: "4px 0 14px" }}>
          Dates are placeholders until officially announced. Edit the date if you know it.
        </div>

        <label>
          Exam
          <select
            value={examKey}
            onChange={(e) => {
              const k = e.target.value;
              setExamKey(k);
              const found = EXAMS.find((x) => x.key === k);
              if (found) setExamDate(found.date);
            }}
          >
            {EXAMS.map((ex) => (
              <option key={ex.key} value={ex.key}>
                {ex.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ marginTop: 10 }}>
          Exam date
          <input
            type="date"
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
          />
        </label>

        <label style={{ marginTop: 10 }}>
          Daily study goal (hours)
          <input
            type="number"
            min={1}
            max={24}
            value={dailyGoalH}
            onChange={(e) => setDailyGoalH(Number(e.target.value))}
          />
        </label>

        <label style={{ marginTop: 10 }}>
          Daily question target
          <input
            type="number"
            min={1}
            max={500}
            value={qTarget}
            onChange={(e) => setQTarget(Number(e.target.value))}
          />
        </label>

        <div className="row" style={{ marginTop: 18, justifyContent: "flex-end" }}>
          <button className="ibtn" onClick={() => setTargetDialogOpen(false)}>
            Cancel
          </button>
          <button className="pbtn" onClick={handleSaveTarget}>
            Save
          </button>
        </div>
      </dialog>

      {/* Global Toast */}
      <div className={`toast ${toastMessage ? "on" : ""}`}>{toastMessage}</div>
    </div>
  );
}
