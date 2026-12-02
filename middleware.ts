import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const isPublic = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)", "/api/webhooks(.*)"]);
// /set-username must stay public so users without a username can reach it
const isSetUsername = createRouteMatcher(["/set-username(.*)"]);
const isGrindhousePage = createRouteMatcher(["/grindhouse", "/grindhouse/(.*)"]);
const isWelcomePage = createRouteMatcher(["/grindhouse/welcome(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublic(req) && !isSetUsername(req)) {
    const { userId, sessionClaims } = await auth.protect();

    // --- Username enforcement ---
    // If the user is signed in but has no Clerk username yet, send them to /set-username.
    // We read `username` from the session token (must be added in Clerk Dashboard →
    // Sessions → Customize session token: { "username": "{{user.username}}" }).
    // If the claim is absent (old token before the customisation was added) we let them through —
    // the /set-username page will also check via useUser() on the client.
    const hasUsername =
      (sessionClaims as Record<string, unknown>)?.username != null &&
      (sessionClaims as Record<string, unknown>)?.username !== "";

    // Only block Grindhouse routes — BTracker (/) keeps working without a Clerk username.
    if (userId && isGrindhousePage(req) && !isWelcomePage(req) && !hasUsername) {
      // Avoid redirect loop if sessionClaims doesn't include the custom claim yet
      // (token was issued before the Clerk Dashboard was updated). We only redirect
      // if the claim is explicitly present and empty/null; if the key is absent we
      // cannot distinguish "no username" from "old token format" so we pass through.
      const claimPresent = Object.prototype.hasOwnProperty.call(
        sessionClaims ?? {},
        "username"
      );
      if (claimPresent) {
        return NextResponse.redirect(new URL("/set-username", req.url));
      }
    }
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/:path*",
  ],
};
