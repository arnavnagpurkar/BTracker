"use client";

import React from "react";

const TOPICS = [
  {
    title: "Focus: start and save a study session",
    text: "Choose Physics, Chemistry, Maths, or Mock Test, then press Start studying. The timer continues on the server if you close the page or switch devices. Press Stop and save when you finish; saved focus time updates your Today total, weekly chart, analysis, and leaderboard.",
  },
  {
    title: "Timer modes: Stop & go and Pomodoro",
    text: "Stop & go counts continuously until you stop. Pomodoro alternates focus and break periods. Set focus minutes, break minutes, long-break minutes, and rounds before starting. Breaks do not count as study time, and timer settings cannot be changed while a session is running.",
  },
  {
    title: "Today ring, questions, and weekly chart",
    text: "The Today ring compares your study hours with your daily goal. Use − and + beside Questions today, or enter a number, to keep your solved-question count. The bar shows progress toward your question target. This week plots daily study hours; the study day resets at 3 AM India time.",
  },
  {
    title: "The five-hour session limit",
    text: "A timer left running for five hours is discarded rather than counted. You will see a notice explaining what happened. This protects your totals and leaderboard from forgotten timers.",
  },
  {
    title: "Board: global rankings and profiles",
    text: "Open Board and choose Global, then Today, This week, or This month. Rankings include saved time and eligible live timer time. A green dot means a person is studying. Select a row to open that person’s profile and available stats.",
  },
  {
    title: "Board: private study groups",
    text: "Choose Groups to see your squad. Create a group or join one with its invite code; you can belong to one group at a time, with up to 25 members. The group view shows members’ live study status and today’s hours. Admins can share the invite code, and any member can leave the group.",
  },
  {
    title: "Chat and nudges",
    text: "Open Chat to talk with your group, or use Nudge beside an idle member to encourage them. Chat is unavailable while your timer is running; stop the timer to open it. Only members of your group can see its group chat.",
  },
  {
    title: "Analysis: subjects, trends, and privacy",
    text: "Analysis shows your daily, weekly, and monthly totals, streak, average session, questions, weekly subject balance, subject-time pie chart, and daily trend. Use Profile Stats Visibility to hide or show detailed stats on your public profile. Your leaderboard hours remain visible.",
  },
  {
    title: "Target, exam countdown, and goals",
    text: "Select Target in the sidebar, or the exam countdown at the top, to choose your exam or a custom date, set your daily study-hour goal, and set your daily question target. Save your changes. The countdown changes color as the exam approaches.",
  },
  {
    title: "Your profile and picture",
    text: "Select your avatar at the bottom of the sidebar to open account options, including your public profile and Analysis. Your username identifies your profile; your display name and profile picture are managed in your account settings. If no picture loads, Grindhouse shows your initials instead.",
  },
  {
    title: "Theme, sidebar, and returning to BTracker",
    text: "On desktop, use Theme to switch between dark and light appearance and the menu button to expand or collapse the sidebar. On mobile, use the bottom navigation. Select Manual whenever you need these instructions, or select BTracker to return to the original tracker homepage.",
  },
  {
    title: "Using Grindhouse on another device",
    text: "Your running timer and saved Grindhouse study sessions are stored on the server, so you can open your account on another device and continue the same timer. Sign in with the same account to see your progress.",
  },
];

const QUICK_START = [
  { title: "1. Pick a subject", text: "Choose what you are studying." },
  { title: "2. Start the timer", text: "Focus; your session keeps running if you leave." },
  { title: "3. Stop and save", text: "Your time updates across Grindhouse." },
];

export default function GuidePage() {
  return (
    <section className="view on">
      <div className="grid">
        <div className="manual-intro">
          <h2 style={{ margin: "0 0 4px", fontSize: 24 }}>How to use Grindhouse</h2>
          <div className="sub">
            A quick start, followed by a clear guide to every part of the app. Open any topic to learn more.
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
              <p className="sub">{topic.text}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
