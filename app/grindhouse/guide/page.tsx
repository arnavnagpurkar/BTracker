"use client";

import React from "react";

const TOPICS = [
  {
    title: "1. Focus Timer & Modes (Stop & Go vs. Pomodoro)",
    text: "Pick Physics, Chemistry, Maths, or Mock Test and press Start studying. Your timer runs directly on the server — meaning you can close the browser tab, lock your phone, or switch between mobile and laptop without losing a single second. Choose Stop & go for open-ended study blocks, or switch to Pomodoro to customize focus length, short breaks, long breaks, and rounds. Only focus intervals count as study time, and settings lock automatically while a session is active so your numbers stay clean. When you finish, hit Stop and save to log the session across Grindhouse and BTracker.",
  },
  {
    title: "2. The 5-Hour Auto-Reset & Fair-Play Rule",
    text: "To keep the leaderboard 100% genuine and prevent forgotten or AFK timers from inflating hours, any single session left running for 5 hours or longer is automatically discarded instead of saved. If a session crosses the 5-hour cap, you will see a clear notice explaining why it was removed. Wrap up and save your sessions within 5 hours — you can always start a fresh session right after a short break.",
  },
  {
    title: "3. Daily Reset (3:30 AM IST), Today Ring & Questions Counter",
    text: "Your study day rolls over at 3:30 AM IST rather than midnight, so late-night study sessions stay grouped with the day you actually studied. Every session is credited to the study day on which it started. On the right side of the Focus screen, the Today ring tracks your cumulative hours against your daily goal, while the Questions today card lets you log solved questions using the − / + buttons or by typing a number directly.",
  },
  {
    title: "4. Live Global Arena & Public Profiles",
    text: "Open Board → Global to see every student on the app ranked in real time across Today, This week (Monday–Sunday), and This month. Rankings combine saved sessions with active live timer progress, and a glowing green dot marks everyone currently studying. Tap any student's row to view their public profile, live status, study totals, streak, and rank — or tap your own profile to manage your display name and picture.",
  },
  {
    title: "5. Private Study Squads & Focus-Locked Chat",
    text: "Switch to Board → Groups to create your own private study squad or join an existing one with an invite code (up to 25 members per group, one group at a time). Inside your squad, you can see what subjects your friends are grinding in real time, spot who is idle, and compare today's hours. Open Chat from the sidebar or bottom bar to talk with your squad — chat automatically locks while your timer is running so nothing breaks your concentration.",
  },
  {
    title: "6. Personalised Analysis & Profile Privacy Controls",
    text: "Open Analysis to dive into your personal study patterns: daily, weekly, and monthly hour totals, your active study streak, average session duration, solved-question progress, weekly subject balance, a subject-time pie chart, and a daily bar trend. Want to keep your detailed breakdown private? Scroll to the bottom of Analysis and switch Profile Stats Visibility off — your detailed stats stay hidden on your public profile while your leaderboard hours remain active.",
  },
  {
    title: "7. Seamless Two-Way BTracker Sync",
    text: "Grindhouse is built directly into BTracker, so your progress never lives in two separate places. Every saved Grindhouse study session (with its date, duration, and subject), your live active timer progress, your daily solved-question count, and your daily hour/question targets automatically sync with BTracker's Overview, Goals, and Statistics views.",
  },
  {
    title: "8. Exam Countdown, Targets, Theme & Navigation",
    text: "Click Target in the sidebar (or tap the exam countdown chip in the top bar) to choose your JEE Main or JEE Advanced exam date — or set a custom date — along with your daily study-hour goal and daily question target. The countdown shifts color automatically as exam day approaches. Use Theme in the desktop sidebar to switch between Dark and Light mode, use the bottom bar on mobile, and click BTracker anytime to return to your main question tracker.",
  },
];

const QUICK_START = [
  { title: "1. Pick a subject & mode", text: "Choose Physics, Chemistry, Maths, or Mock Test in Stop & go or Pomodoro mode." },
  { title: "2. Lock in & study", text: "Your clock runs on the server — close the tab or lock your phone anytime." },
  { title: "3. Stop, save & climb", text: "Every saved session updates your Analysis, the Global Board, and BTracker." },
];

export default function GuidePage() {
  return (
    <section className="view on">
      <div className="grid">
        <div className="manual-intro">
          <h2 style={{ margin: "0 0 4px", fontSize: 24 }}>How to use Grindhouse</h2>
          <div className="sub">
            Everything you need to know about the live focus timer, global leaderboard, private squads, analysis, and BTracker sync.
          </div>

          <div className="guide-steps">
            {QUICK_START.map((step) => (
              <div className="guide-step card" key={step.title}>
                <b>{step.title}</b>
                <span className="sub">{step.text}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card guide-manual">
          {TOPICS.map((topic, index) => (
            <details key={topic.title} open={index === 0}>
              <summary>{topic.title}</summary>
              <p className="sub" style={{ lineHeight: 1.65 }}>{topic.text}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
