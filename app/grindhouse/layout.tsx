import React from "react";
import "@/components/gh/grindhouse.css";
import GrindhouseShell from "@/components/gh/GrindhouseShell";
import { GrindhouseProvider } from "@/components/gh/GrindhouseContext";
import UsernameEnforcer from "@/components/gh/UsernameEnforcer";

const GRINDHOUSE_ICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://w3.org" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#12141a"/><circle cx="32" cy="34" r="19" fill="none" stroke="#f59e0b" stroke-width="5" stroke-dasharray="92 28" stroke-linecap="round"/><path d="M32 10v6M26 9h12M32 34l9-7" stroke="#f59e0b" stroke-width="4.5" stroke-linecap="round"/><circle cx="32" cy="34" r="3" fill="#f43f5e"/></svg>`
  );

export const metadata = {
  title: "Grindhouse - Social JEE Study Tracker",
  description: "A social study-time tracker with leaderboard and squad groups for JEE aspirants.",
  icons: {
    icon: GRINDHOUSE_ICON,
    shortcut: GRINDHOUSE_ICON,
    apple: GRINDHOUSE_ICON,
  },
};

export default function GrindhouseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap"
      />
      <UsernameEnforcer />
      <GrindhouseProvider>
        <GrindhouseShell>{children}</GrindhouseShell>
      </GrindhouseProvider>
    </>
  );
}
