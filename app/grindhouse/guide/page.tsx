"use client";

import React from "react";
import Link from "next/link";

const TOPICS = [
  {
    title: "Start a study session",
    text: "Open Focus, pick a subject (Physics, Chemistry, Maths or Mock Test), and press Start. Press Stop and save when you finish. Only time from the live timer counts toward Today and the leaderboard. The timer keeps running if you close the tab or lock your phone.",
  },
  {
    title: "Pomodoro mode",
    text: "Switch to Pomodoro and set your own focus, break and long-break minutes and number of rounds. Break time is not counted as study time. Change the settings before you start, not during a session.",
  },
  {
    title: "The 5-hour rule",
    text: "A session that runs past 5 hours is deleted and none of it is counted, so a forgotten timer can’t fake hours. You’ll see a notice next time you open the app. Time you add by hand counts in your own stats only, never on the leaderboard.",
  },
  {
    title: "Leaderboard",
    text: "Global is one list ranked by hours, for today, this week or this month. A blinking green dot means that person is studying right now. Tap a name to see their profile. Tap your own avatar to manage your account.",
  },
  {
    title: "Groups and chat",
    text: "Groups are optional, private, and limited to 25 people. You can be in one group at a time. Join with an invite code, or accept an invite an admin sends to your username. The Groups tab shows who is studying or idle, and you can nudge idle friends. Chat is switched off while your timer is running so it can’t distract you.",
  },
  {
    title: "Target and goals",
    text: "Choose your exam (JEE Main or Advanced, any year, or a custom date), your daily study hours and your daily question target. The countdown turns amber under 100 days and red under 30. Your study day resets at 3 AM, so late-night sessions count for the day you started.",
  },
  {
    title: "Switching devices",
    text: "Your timer lives on the server, not in your browser. Start on your laptop, switch to your phone, and the same session is still running. Stop it from whichever device is in your hand.",
  },
  {
    title: "What other people can see",
    text: "Everyone can see your display name, picture, username and your hours on the leaderboard. Your subject breakdown, question counts and personal stats stay private. Groups are private too: only members see each other’s live status, and only group members can read the chat.",
  },
];

export default function GuidePage() {
  return (
    <section className="view on">
      <div className="grid">
        <div>
          <h2 style={{ margin: "0 0 4px", fontSize: 24 }}>How to use Grindhouse</h2>
          <div className="sub">
            Everything you need, from your first session to squads and personal targets. Tap a topic to open it.
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: 12,
              marginTop: 16,
            }}
          >
            <div className="card" style={{ padding: 16 }}>
              <b>1. Pick a subject</b>
              <div className="sub">Physics, Chemistry, Maths, or Mock Test</div>
            </div>
            <div className="card" style={{ padding: 16 }}>
              <b>2. Start the timer</b>
              <div className="sub">It keeps running if you close the tab</div>
            </div>
            <div className="card" style={{ padding: 16 }}>
              <b>3. Stop and save</b>
              <div className="sub">Your hours land on the leaderboard</div>
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: 20 }}>
          {TOPICS.map((t, idx) => (
            <details
              key={t.title}
              open={idx === 0}
              style={{
                borderBottom: idx < TOPICS.length - 1 ? "1px solid var(--edge)" : "none",
                padding: "14px 4px",
              }}
            >
              <summary
                style={{
                  fontWeight: 600,
                  fontSize: 15,
                  cursor: "pointer",
                  listStyle: "none",
                }}
              >
                {t.title}
              </summary>
              <p className="sub" style={{ margin: "10px 0 0", lineHeight: 1.6 }}>
                {t.text}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
