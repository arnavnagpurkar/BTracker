"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useUser, useSession } from "@clerk/nextjs";
import { validateUsername } from "@/lib/gh/rules";
import "@/components/gh/grindhouse.css";

function SetUsernameContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = searchParams.get("returnTo") || "/grindhouse";

  const { isLoaded, isSignedIn, user } = useUser();
  const { session } = useSession();

  const [username, setUsername] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<{
    checking: boolean;
    available?: boolean;
    error?: string;
  }>({ checking: false });

  // If user already has a Clerk username, redirect them immediately
  useEffect(() => {
    if (isLoaded && isSignedIn && user?.username) {
      router.replace(returnTo);
    }
  }, [isLoaded, isSignedIn, user?.username, returnTo, router]);

  // Live availability check while typing
  useEffect(() => {
    if (!username.trim()) {
      setStatus({ checking: false });
      return;
    }

    const clean = username.trim().toLowerCase();
    const localValidation = validateUsername(clean);
    if (!localValidation.valid) {
      setStatus({
        checking: false,
        available: false,
        error: localValidation.error,
      });
      return;
    }

    setStatus({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/gh/me?check=${encodeURIComponent(clean)}`);
        if (res.ok) {
          const data = await res.json();
          setStatus({
            checking: false,
            available: data.available,
            error: data.error,
          });
        } else {
          setStatus({ checking: false, available: false, error: "Availability check failed." });
        }
      } catch {
        setStatus({ checking: false, available: false, error: "Network error." });
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [username]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || submitting) return;

    const clean = username.trim().toLowerCase();
    const v = validateUsername(clean);
    if (!v.valid) {
      setError(v.error || "Invalid username.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      // 1. Update username via backend API (bypasses client-side re-verification prompt)
      const res = await fetch("/api/gh/set-username", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: clean,
          displayName: user.firstName || clean,
          avatarHue: 35,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Could not set username. It might already be taken.");
        setSubmitting(false);
        return;
      }

      // 2. Reload session token and user so Clerk picks up the new username immediately
      if (session) {
        await session.reload();
      }
      if (user && typeof (user as any).reload === "function") {
        await (user as any).reload();
      }

      router.replace(returnTo);
    } catch (err: any) {
      setError(err?.message || "Could not set username. Please try again.");
      setSubmitting(false);
    }
  };

  if (!isLoaded) {
    return null;
  }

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
          maxWidth: 440,
          padding: 28,
        }}
      >
        {/* Brand logo header */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
          <svg className="logo" viewBox="0 0 36 36" style={{ width: 40, height: 40 }} aria-hidden="true">
            <defs>
              <linearGradient id="setusernamelgrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f43f5e" />
                <stop offset="1" stopColor="#f59e0b" />
              </linearGradient>
            </defs>
            <rect width="36" height="36" rx="11" fill="url(#setusernamelgrad)" />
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
            <h2 style={{ margin: 0, fontSize: 19 }}>Choose your username</h2>
            <div className="sub">Required to continue</div>
          </div>
        </div>

        <p className="sub" style={{ margin: "0 0 16px", lineHeight: 1.5 }}>
          Your permanent handle on the global study leaderboard, squad chat, and profile. Use 3 to 20 lowercase letters, numbers, or underscores.
        </p>

        {error && (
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
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label>
            Username
            <input
              type="text"
              placeholder="e.g. aarav_jee"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
              maxLength={20}
              autoFocus
              required
            />
          </label>

          <div style={{ minHeight: 24, marginTop: 6, fontSize: 12 }}>
            {status.checking ? (
              <span className="sub">Checking availability...</span>
            ) : status.available ? (
              <span style={{ color: "var(--ok)" }}>✓ Username is available!</span>
            ) : status.error ? (
              <span style={{ color: "var(--sc)" }}>{status.error}</span>
            ) : null}
          </div>

          <button
            type="submit"
            className="pbtn"
            style={{
              width: "100%",
              marginTop: 18,
              padding: "13px 0",
              fontWeight: 600,
              fontSize: 15,
              borderRadius: 12,
              background: status.available && !submitting ? "#fafafa" : "rgba(255,255,255,.14)",
              color: status.available && !submitting ? "#09090b" : "rgba(255,255,255,.5)",
              border: 0,
              cursor: status.available && !submitting ? "pointer" : "not-allowed",
              transition: "all .2s ease",
            }}
            disabled={!status.available || submitting}
          >
            {submitting ? "Saving username..." : "Set username & continue"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function SetUsernamePage() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <SetUsernameContent />
    </Suspense>
  );
}
