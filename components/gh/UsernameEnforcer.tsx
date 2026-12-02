"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";

/**
 * UsernameEnforcer guarantees every signed-in user has a Clerk username.
 * If a user is signed in but has no username set, they are redirected
 * to /set-username.
 */
export default function UsernameEnforcer() {
  const pathname = usePathname();
  const router = useRouter();
  const { isLoaded, isSignedIn, user } = useUser();

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) return;

    // Do not redirect if already on /set-username, /sign-in, or /sign-up
    if (
      pathname.startsWith("/set-username") ||
      pathname.startsWith("/sign-in") ||
      pathname.startsWith("/sign-up")
    ) {
      return;
    }

    // If signed-in user has no username set, enforce it
    if (!user.username) {
      router.replace(`/set-username?returnTo=${encodeURIComponent(pathname)}`);
    }
  }, [isLoaded, isSignedIn, user, pathname, router]);

  return null;
}
