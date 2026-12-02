import React from "react";
import "@/components/gh/grindhouse.css";
import GrindhouseShell from "@/components/gh/GrindhouseShell";
import { GrindhouseProvider } from "@/components/gh/GrindhouseContext";
import UsernameEnforcer from "@/components/gh/UsernameEnforcer";

export const metadata = {
  title: "Grindhouse - Social JEE Study Tracker",
  description: "A social study-time tracker with leaderboard and squad groups for JEE aspirants.",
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
