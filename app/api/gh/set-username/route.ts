import { NextRequest } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { requireAuthUser, jsonResponse, errorResponse } from "@/lib/gh/http";
import { validateUsername } from "@/lib/gh/rules";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { isDbConfigured } from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";

  const validation = validateUsername(username);
  if (!validation.valid) {
    return errorResponse(validation.error || "Invalid username.", 400);
  }

  const databaseConfigured = isDbConfigured();
  if (!databaseConfigured && process.env.NODE_ENV === "production") {
    return errorResponse("Profile database is not configured.", 503);
  }

  // 1. Update username directly via Clerk Backend API using CLERK_SECRET_KEY.
  // Administrative backend calls do NOT prompt the user for additional verification.
  let clerkAvatarUrl: string | null = null;
  try {
    const client = await clerkClient();
    const clerkUser = await client.users.updateUser(userId, { username });
    clerkAvatarUrl = clerkUser.imageUrl ?? null;
  } catch (err: any) {
    const clerkMsg =
      err?.errors?.[0]?.longMessage ||
      err?.errors?.[0]?.message ||
      err?.message ||
      "Could not update username in Clerk.";
    return errorResponse(clerkMsg, 400);
  }

  // 2. Also ensure profile is created or updated in Grindhouse database
  if (databaseConfigured) {
    try {
      await ensureSchema();
      const sql = db();
      await sql`
        insert into gh_profiles (user_id, username, display_name, avatar_hue, avatar_url)
        values (${userId}, ${username}, ${body?.displayName || username}, ${body?.avatarHue ?? 35}, ${clerkAvatarUrl})
        on conflict (user_id) do update
        set username = ${username},
            display_name = coalesce(nullif(${body?.displayName || ""}, ''), gh_profiles.display_name),
            avatar_url = coalesce(gh_profiles.avatar_url, excluded.avatar_url)
      `;
    } catch (dbErr) {
      console.warn("[api/gh/set-username] DB profile sync warning:", (dbErr as Error).message);
      return errorResponse("Could not save your profile. Please try again.", 503);
    }
  }

  return jsonResponse({ ok: true, username });
}
