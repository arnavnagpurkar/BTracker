"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUser, useSession } from "@clerk/nextjs";
import { validateUsername, validateDisplayName } from "@/lib/gh/rules";
import "@/components/gh/grindhouse.css";

const HUES = [35, 0, 150, 215, 270, 330];

const EXAMS = [
  { key: "jee-main-2027-jan", label: "JEE Main 2027 (January)", date: "2027-01-21" },
  { key: "jee-main-2027-apr", label: "JEE Main 2027 (April)", date: "2027-04-01" },
  { key: "jee-adv-2027", label: "JEE Advanced 2027", date: "2027-05-17" },
  { key: "jee-main-2028-jan", label: "JEE Main 2028 (January)", date: "2028-01-21" },
  { key: "jee-main-2028-apr", label: "JEE Main 2028 (April)", date: "2028-04-01" },
  { key: "jee-adv-2028", label: "JEE Advanced 2028", date: "2028-05-14" },
  { key: "custom", label: "Custom date", date: "2027-01-21" },
];

export default function WelcomePage() {
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { session } = useSession();

  const [step, setStep] = useState(1);
  const [username, setUsername] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    error?: string;
  }>({ checking: false });

  const [displayName, setDisplayName] = useState("");
  const [avatarHue, setAvatarHue] = useState(35);

  const [examKey, setExamKey] = useState("jee-main-2027-jan");
  const [examDate, setExamDate] = useState("2027-01-21");
  const [dailyGoalH, setDailyGoalH] = useState(8);
  const [qTarget, setQTarget] = useState(50);

  const [inviteCode, setInviteCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState("");

  // Pre-fill from Clerk user account if available
  useEffect(() => {
    if (isLoaded && user) {
      if (user.username && !username) {
        setUsername(user.username);
      }
      if (user.firstName && !displayName) {
        setDisplayName(user.firstName);
      }
    }
  }, [isLoaded, user]);

  // Live availability check while typing username
  useEffect(() => {
    if (!username.trim()) {
      setUsernameStatus({ checking: false });
      return;
    }

    const clean = username.trim().toLowerCase();
    const localValidation = validateUsername(clean);
    if (!localValidation.valid) {
      setUsernameStatus({
        checking: false,
        available: false,
        error: localValidation.error,
      });
      return;
    }

    setUsernameStatus({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/gh/me?check=${encodeURIComponent(clean)}`);
        if (res.ok) {
          const data = await res.json();
          setUsernameStatus({
            checking: false,
            available: data.available,
            error: data.error,
          });
        } else {
          setUsernameStatus({ checking: false, available: false, error: "Availability check failed." });
        }
      } catch {
        setUsernameStatus({ checking: false, available: false, error: "Network error." });
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [username]);

  const handleFinish = async () => {
    setSubmitting(true);
    setGeneralError("");
    try {
      const cleanUsername = username.trim().toLowerCase();

      // 0. Sync username to Clerk backend if user does not have one yet
      if (user && !user.username) {
        const setRes = await fetch("/api/gh/set-username", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username: cleanUsername,
            displayName: displayName.trim() || cleanUsername,
            avatarHue,
          }),
        });
        if (!setRes.ok) {
          const err = await setRes.json().catch(() => ({}));
          setGeneralError(err.error || "Could not set username in Clerk.");
          setSubmitting(false);
          return;
        }
        if (session) await session.reload();
        if (user && typeof (user as any).reload === "function") await (user as any).reload();
      }

      // 1. Create profile
      const createRes = await fetch("/api/gh/me", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: cleanUsername,
          displayName: displayName.trim() || cleanUsername,
          avatarHue,
        }),
      });

      if (!createRes.ok) {
        const err = await createRes.json().catch(() => ({}));
        setGeneralError(err.error || "Could not create profile.");
        setSubmitting(false);
        return;
      }

      // 2. Save goals
      await fetch("/api/gh/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          examKey,
          examDate,
          dailyGoalH,
          qTarget,
        }),
      });

      // 3. Optional join group
      if (inviteCode.trim()) {
        await fetch("/api/gh/groups/join", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: inviteCode.trim().toUpperCase() }),
        });
      }

      router.push("/grindhouse");
    } catch {
      setGeneralError("An error occurred during onboarding.");
      setSubmitting(false);
    }
  };

  return (
    <div
      className="gh-app"
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "20px 16px",
      }}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: 460,
          padding: 28,
        }}
      >
        {/* Brand logo header */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <svg className="logo" viewBox="0 0 36 36" style={{ width: 38, height: 38 }}>
            <defs>
              <linearGradient id="welcomelgrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f43f5e" />
                <stop offset="1" stopColor="#f59e0b" />
              </linearGradient>
            </defs>
            <rect width="36" height="36" rx="11" fill="url(#welcomelgrad)" />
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
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>Welcome to Grindhouse</h2>
            <div className="sub">Step {step} of 4</div>
          </div>
        </div>

        {generalError && (
          <div
            style={{
              padding: "10px 14px",
              background: "rgba(244,63,94,.15)",
              border: "1px solid #f43f5e",
              borderRadius: 10,
              marginBottom: 16,
              color: "#f43f5e",
              fontSize: 13,
            }}
          >
            {generalError}
          </div>
        )}

        {/* STEP 1: Choose Username */}
        {step === 1 && (
          <div>
            <h3 style={{ margin: "0 0 6px" }}>Choose your username</h3>
            <p className="sub" style={{ margin: "0 0 16px" }}>
              Your permanent handle on the global leaderboard. Use 3-20 lowercase letters, numbers, or underscores.
            </p>

            <label>
              Username
              <input
                type="text"
                placeholder="e.g. aarav_jee"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                autoFocus
              />
            </label>

            <div style={{ minHeight: 24, marginTop: 6, fontSize: 12 }}>
              {usernameStatus.checking ? (
                <span className="sub">Checking availability...</span>
              ) : usernameStatus.available ? (
                <span style={{ color: "var(--ok)" }}>✓ Username is available!</span>
              ) : usernameStatus.error ? (
                <span style={{ color: "var(--sc)" }}>{usernameStatus.error}</span>
              ) : null}
            </div>

            <button
              className="pbtn"
              style={{
                width: "100%",
                marginTop: 18,
                padding: "13px 0",
                fontWeight: 600,
                fontSize: 15,
                borderRadius: 12,
                background: usernameStatus.available ? "#fafafa" : "rgba(255,255,255,.14)",
                color: usernameStatus.available ? "#09090b" : "rgba(255,255,255,.5)",
                border: 0,
                cursor: usernameStatus.available ? "pointer" : "not-allowed",
              }}
              disabled={!usernameStatus.available}
              onClick={() => {
                if (!displayName) setDisplayName(username);
                setStep(2);
              }}
            >
              Continue
            </button>
          </div>
        )}

        {/* STEP 2: Display Name & Avatar Hue */}
        {step === 2 && (
          <div>
            <h3 style={{ margin: "0 0 6px" }}>Your identity</h3>
            <p className="sub" style={{ margin: "0 0 16px" }}>
              Your name and color shown on the study leaderboard.
            </p>

            <div className="row" style={{ marginBottom: 18 }}>
              <span
                className="av"
                style={{
                  width: 58,
                  height: 58,
                  fontSize: 24,
                  background: `hsl(${avatarHue} 50% 36%)`,
                }}
              >
                {displayName[0]?.toUpperCase() || username[0]?.toUpperCase() || "Y"}
              </span>
              <div>
                <b>Preset color</b>
                <div className="sub">Select an avatar hue</div>
              </div>
            </div>

            <div className="row" style={{ gap: 8, marginBottom: 18 }}>
              {HUES.map((h) => (
                <button
                  key={h}
                  onClick={() => setAvatarHue(h)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: "50%",
                    background: `hsl(${h} 50% 36%)`,
                    border: h === avatarHue ? "2px solid #fff" : "1px solid transparent",
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>

            <label>
              Display Name
              <input
                type="text"
                placeholder="Your display name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={50}
              />
            </label>

            <div className="row" style={{ marginTop: 22, gap: 10 }}>
              <button className="ibtn" onClick={() => setStep(1)}>
                Back
              </button>
              <button
                className="pbtn"
                style={{ flex: 1 }}
                disabled={!validateDisplayName(displayName).valid}
                onClick={() => setStep(3)}
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Exam Target & Daily Goals */}
        {step === 3 && (
          <div>
            <h3 style={{ margin: "0 0 6px" }}>Your study goals</h3>
            <p className="sub" style={{ margin: "0 0 16px" }}>
              Set your target exam date and daily study targets.
            </p>

            <label>
              Target Exam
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
              Exam Date
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
              />
            </label>

            <label style={{ marginTop: 10 }}>
              Daily Study Goal (Hours)
              <input
                type="number"
                min={1}
                max={24}
                value={dailyGoalH}
                onChange={(e) => setDailyGoalH(Number(e.target.value))}
              />
            </label>

            <label style={{ marginTop: 10 }}>
              Daily Question Target
              <input
                type="number"
                min={1}
                max={500}
                value={qTarget}
                onChange={(e) => setQTarget(Number(e.target.value))}
              />
            </label>

            <div className="row" style={{ marginTop: 22, gap: 10 }}>
              <button className="ibtn" onClick={() => setStep(2)}>
                Back
              </button>
              <button className="pbtn" style={{ flex: 1 }} onClick={() => setStep(4)}>
                Continue
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Optional Group Code */}
        {step === 4 && (
          <div>
            <h3 style={{ margin: "0 0 6px" }}>Join a group (Optional)</h3>
            <p className="sub" style={{ margin: "0 0 16px" }}>
              Have an invite code from a squad admin? Enter it below, or skip to finish setup.
            </p>

            <label>
              Invite Code
              <input
                type="text"
                placeholder="GH-XXXX (Optional)"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              />
            </label>

            <div className="row" style={{ marginTop: 26, gap: 10 }}>
              <button className="ibtn" onClick={() => setStep(3)}>
                Back
              </button>
              <button
                className="pbtn"
                style={{ flex: 1 }}
                disabled={submitting}
                onClick={handleFinish}
              >
                {submitting ? "Finishing..." : "Enter Grindhouse"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
