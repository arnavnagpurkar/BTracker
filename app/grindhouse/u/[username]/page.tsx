"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useGrindhouse } from "@/components/gh/GrindhouseContext";
import { SUBJECT_NAMES } from "@/lib/gh/rules";

const SUBJECT_COLORS = ["#f43f5e", "#f59e0b", "#3b82f6", "#8b5cf6"];

export default function UserProfilePage() {
  const params = useParams();
  const router = useRouter();
  const username = params.username as string;
  const { setProfile } = useGrindhouse();

  const [profileData, setProfileData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewerGroup, setViewerGroup] = useState<any>(null);
  const [previewAsOther, setPreviewAsOther] = useState(false);
  const [togglingPrivacy, setTogglingPrivacy] = useState(false);
  const [toastMessage, setToastMessage] = useState("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 2400);
  };

  const fetchProfileAndGroup = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    try {
      const qs = previewAsOther ? "?preview=public" : "";
      const [userRes, groupRes] = await Promise.all([
        fetch(`/api/gh/users/${encodeURIComponent(username)}${qs}`),
        fetch("/api/gh/groups/mine"),
      ]);

      if (userRes.ok) {
        const uData = await userRes.json();
        setProfileData(uData);
        setError(null);
      } else {
        setError("User not found.");
      }

      if (groupRes.ok) {
        const gData = await groupRes.json();
        setViewerGroup(gData.group);
      }
    } catch {
      setError("Error loading profile.");
    } finally {
      setLoading(false);
    }
  }, [username, previewAsOther]);

  useEffect(() => {
    fetchProfileAndGroup();
  }, [fetchProfileAndGroup]);

  const handleInviteToGroup = async () => {
    try {
      const res = await fetch("/api/gh/groups/invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username }),
      });
      if (res.ok) {
        showToast(`Invite sent to @${username}. It expires in 7 days.`);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Could not send invite");
      }
    } catch {
      showToast("Network error sending invite");
    }
  };

  const handleTogglePrivacy = async () => {
    if (!profileData || togglingPrivacy) return;
    setTogglingPrivacy(true);
    const nextHidden = !profileData.statsHidden;
    try {
      const res = await fetch("/api/gh/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ statsHidden: nextHidden }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.profile) setProfile(data.profile);
        showToast(
          nextHidden
            ? "Your stats are now hidden from other users."
            : "Your stats are now visible to other users."
        );
        await fetchProfileAndGroup();
      } else {
        showToast("Could not update privacy setting");
      }
    } catch {
      showToast("Network error updating privacy");
    } finally {
      setTogglingPrivacy(false);
    }
  };

  if (loading) {
    return (
      <div className="grid">
        <button className="ibtn" onClick={() => router.back()} style={{ justifySelf: "start" }}>
          ← Back
        </button>
        <div className="card sub">Loading profile...</div>
      </div>
    );
  }

  if (error || !profileData) {
    return (
      <div className="grid">
        <button className="ibtn" onClick={() => router.back()} style={{ justifySelf: "start" }}>
          ← Back
        </button>
        <div className="card">
          <b>{error || "User not found"}</b>
          <div className="sub" style={{ marginTop: 8 }}>
            No profile exists for @{username}.
          </div>
        </div>
      </div>
    );
  }

  const canInvite =
    viewerGroup?.isAdmin &&
    !profileData.inMyGroup &&
    !profileData.isMe;

  const statsVisible = profileData.statsVisible !== false;
  const kpis = statsVisible
    ? [
        { label: "Today", value: `${profileData.today ?? 0} h` },
        { label: "This week", value: `${profileData.week ?? 0} h` },
        { label: "This month", value: `${profileData.month ?? 0} h` },
        { label: "Week rank", value: `#${profileData.weekRank ?? 1}` },
        { label: "Streak", value: `${profileData.streak ?? 0} days` },
        {
          label: "Avg session",
          value: `${((profileData.avgSessionSeconds ?? 0) / 3600).toFixed(1)} h`,
        },
        { label: "Questions today", value: `${profileData.questionsToday ?? 0}` },
      ]
    : [];

  const breakdown: number[] = Array.isArray(profileData.subjectBreakdown)
    ? profileData.subjectBreakdown
    : [0, 0, 0, 0];
  const totalWeekSubSec = breakdown.reduce((a, b) => a + b, 0);

  return (
    <div className="grid">
      <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
        <button className="ibtn" onClick={() => router.back()}>
          ← Back
        </button>
        <span className="sp" />
        {profileData.isMe && (
          <>
            <button
              className="ibtn"
              onClick={() => setPreviewAsOther((v) => !v)}
            >
              {previewAsOther ? "Exit public preview" : "Preview as others see"}
            </button>
            <button
              className="ibtn"
              disabled={togglingPrivacy}
              onClick={handleTogglePrivacy}
            >
              {profileData.statsHidden ? "Stats: Hidden (Make visible)" : "Stats: Visible (Hide)"}
            </button>
            <Link href="/grindhouse/stats" className="pbtn" style={{ textDecoration: "none" }}>
              Analysis Dashboard
            </Link>
          </>
        )}
      </div>

      {/* Header card */}
      <div className="card row" style={{ gap: 16, flexWrap: "wrap" }}>
        <span
          className="av"
          style={{
            width: 72,
            height: 72,
            fontSize: 28,
            background: profileData.avatarUrl ? "transparent" : `hsl(${profileData.avatarHue} 50% 36%)`,
            overflow: "hidden",
          }}
        >
          {profileData.avatarUrl ? (
            <img
              src={profileData.avatarUrl}
              alt={profileData.displayName}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            profileData.displayName[0]?.toUpperCase()
          )}
        </span>

        <div>
          <b style={{ fontSize: 22 }}>
            {profileData.displayName}
            {profileData.isMe && !previewAsOther ? " (you)" : ""}
          </b>
          <div className="sub">@{profileData.username}</div>
          <div className="sub" style={{ marginTop: 4 }}>
            {profileData.live ? (
              <>
                <i className="dot" />
                Studying now
              </>
            ) : (
              <>
                <i className="dot off" />
                Not studying
              </>
            )}
          </div>
        </div>

        <span className="sp" />

        {canInvite && (
          <button className="pbtn" onClick={handleInviteToGroup}>
            Invite to my group
          </button>
        )}
      </div>

      {!statsVisible ? (
        <div className="card" style={{ padding: "28px 22px", textAlign: "center" }}>
          <b style={{ fontSize: 16, display: "block", marginBottom: 6 }}>
            Stats are hidden by this user
          </b>
          <div className="sub">
            @{profileData.username} has chosen to keep their study hours and analysis private.
          </div>
        </div>
      ) : (
        <>
          {/* KPI Cards Grid */}
          <div
            className="kpis"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: 12,
            }}
          >
            {kpis.map((k) => (
              <div key={k.label} className="card" style={{ padding: "16px 18px" }}>
                <b style={{ fontSize: 24, display: "block" }}>{k.value}</b>
                <span className="sub">{k.label}</span>
              </div>
            ))}
          </div>

          {/* Weekly Subject Breakdown */}
          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>This week by subject</h3>
            <div className="grid" style={{ gap: 10 }}>
              {SUBJECT_NAMES.map((name, idx) => {
                const sec = breakdown[idx] || 0;
                const pct = totalWeekSubSec > 0 ? Math.round((sec / totalWeekSubSec) * 100) : 0;
                return (
                  <div key={name}>
                    <div className="row" style={{ marginBottom: 4 }}>
                      <span style={{ fontWeight: 500 }}>{name}</span>
                      <span className="sp" />
                      <span className="sub">
                        {(sec / 3600).toFixed(1)} h ({pct}%)
                      </span>
                    </div>
                    <div className="bar" style={{ marginTop: 0 }}>
                      <i
                        style={{
                          width: `${pct}%`,
                          background: SUBJECT_COLORS[idx],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      <div className={`toast ${toastMessage ? "on" : ""}`}>{toastMessage}</div>
    </div>
  );
}
