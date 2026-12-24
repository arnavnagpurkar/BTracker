import { NextRequest } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { jsonResponse, errorResponse, requireAuthUser } from "@/lib/gh/http";
import {
  validateUsername,
  validateDisplayName,
  validateAvatarHue,
  isValidISODate,
  DEFAULT_SUBJECTS,
  normalizeSubjects,
  validateSubjects,
} from "@/lib/gh/rules";
import type { GhProfile } from "@/lib/gh/types";
import { isDbConfigured, syncDevProfileFromClerk } from "@/lib/gh/devStore";
import { invalidateAllUserCaches } from "@/lib/gh/syncCache";

export const dynamic = "force-dynamic";

function mapProfileRow(row: any): GhProfile {
  const examDateValue = row.exam_date;
  const examDate = examDateValue
    ? examDateValue instanceof Date && Number.isFinite(examDateValue.getTime())
      ? examDateValue.toISOString().slice(0, 10)
      : String(examDateValue).slice(0, 10)
    : null;
  return {
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarHue: Number(row.avatar_hue),
    avatarUrl: row.avatar_url ?? null,
    examKey: row.exam_key,
    examDate: isValidISODate(examDate) ? examDate : null,
    dailyGoalH: Number(row.daily_goal_h),
    qTarget: Number(row.q_target),
    statsHidden: Boolean(row.stats_hidden),
    subjects: normalizeSubjects(row.subjects),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function GET(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const check = req.nextUrl.searchParams.get("check");
  if (check !== null) {
    const v = validateUsername(check);
    if (!v.valid) {
      return jsonResponse({ available: false, error: v.error });
    }
    const clean = check.trim().toLowerCase();
    try {
      const url = process.env.DATABASE_URL;
      if (url && !url.includes("@host/")) {
        await ensureSchema();
        const sql = db();
        const rows = await sql`select user_id from gh_profiles where username = ${clean}`;
        if (rows.length > 0) {
          if (rows[0].user_id === userId) {
            return jsonResponse({ available: true });
          }
          return jsonResponse({ available: false, error: "Username is already taken." });
        }
      }
    } catch (err) {
      console.warn("[api/gh/me] DB check warning:", (err as Error).message);
    }
    return jsonResponse({ available: true });
  }

  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await ensureSchema();
      const sql = db();
      const rows = await sql`select * from gh_profiles where user_id = ${userId}`;
      if (rows.length) {
        let profileRow = rows[0];
        try {
          const clerkUser = await currentUser();
          if (clerkUser?.id === userId) {
            const nextAvatarUrl = clerkUser.hasImage ? clerkUser.imageUrl : null;
            const clerkName = [clerkUser.firstName, clerkUser.lastName]
              .filter(Boolean)
              .join(" ")
              .trim();
            const nextDisplayName =
              clerkName && validateDisplayName(clerkName).valid
                ? clerkName
                : profileRow.display_name;

            if (
              nextAvatarUrl !== (profileRow.avatar_url ?? null) ||
              nextDisplayName !== profileRow.display_name
            ) {
              const updatedRows = await sql`
                update gh_profiles
                set avatar_url = ${nextAvatarUrl},
                    display_name = ${nextDisplayName}
                where user_id = ${userId}
                returning *
              `;
              if (updatedRows.length) profileRow = updatedRows[0];
            }
          }
        } catch (err) {
          console.warn("[api/gh/me] Clerk profile sync warning:", (err as Error).message);
        }
        return jsonResponse({ profile: mapProfileRow(profileRow) });
      }
    }
  } catch (err) {
    console.warn("[api/gh/me] Profile fetch warning:", (err as Error).message);
  }

  if (!isDbConfigured()) {
    const devProf = await syncDevProfileFromClerk(userId);
    return jsonResponse({ profile: devProf });
  }

  return jsonResponse({ profile: null });
}

export async function POST(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const body = await req.json().catch(() => null);
  if (!body) return errorResponse("Invalid JSON payload.", 400);

  const { username, displayName, avatarHue } = body;

  const uv = validateUsername(username);
  if (!uv.valid) {
    return errorResponse(uv.error || "Invalid username.", 400, { code: "invalid_username" });
  }
  const cleanUsername = username.trim().toLowerCase();

  const dv = validateDisplayName(displayName);
  if (!dv.valid) {
    return errorResponse(dv.error || "Invalid display name.", 400, { code: "invalid_display_name" });
  }

  let hue = 35;
  if (avatarHue !== undefined) {
    const hv = validateAvatarHue(avatarHue);
    if (!hv.valid) {
      return errorResponse(hv.error || "Invalid avatar hue.", 400, { code: "invalid_avatar_hue" });
    }
    hue = avatarHue;
  }

  let clerkAvatarUrl: string | null = null;
  try {
    const clerkUser = await currentUser();
    if (clerkUser?.id === userId) clerkAvatarUrl = clerkUser.imageUrl ?? null;
  } catch (err) {
    console.warn("[api/gh/me] Clerk avatar lookup warning:", (err as Error).message);
  }

  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await ensureSchema();
      const sql = db();

      const existing = await sql`select user_id from gh_profiles where user_id = ${userId}`;
      if (existing.length > 0) {
        return errorResponse("Profile already exists.", 409, { code: "exists" });
      }

      const taken = await sql`select user_id from gh_profiles where username = ${cleanUsername}`;
      if (taken.length > 0) {
        return errorResponse("Username is already taken.", 409, { code: "username_taken" });
      }

      const rows = await sql`
        insert into gh_profiles (user_id, username, display_name, avatar_hue, avatar_url)
        values (${userId}, ${cleanUsername}, ${displayName.trim()}, ${hue}, ${clerkAvatarUrl})
        returning *
      `;

      return jsonResponse({ profile: mapProfileRow(rows[0]) }, 201);
    }
  } catch (err) {
    console.warn("[api/gh/me] Profile create warning:", (err as Error).message);
  }

  // Graceful development fallback
  return jsonResponse(
    {
      profile: {
        userId,
        username: cleanUsername,
        displayName: displayName.trim() || cleanUsername,
        avatarHue: hue,
        avatarUrl: clerkAvatarUrl,
        examKey: "jee-main-2027-jan",
        examDate: "2027-01-21",
        dailyGoalH: 8,
        qTarget: 50,
        subjects: DEFAULT_SUBJECTS.map((s) => ({ ...s })),
        createdAt: new Date().toISOString(),
      },
    },
    201
  );
}

export async function PATCH(req: NextRequest) {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  let current: any = null;
  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await ensureSchema();
      const sql = db();
      const rows = await sql`select * from gh_profiles where user_id = ${userId}`;
      if (rows.length) {
        current = rows[0];
      }
    }
  } catch (err) {
    console.warn("[api/gh/me] Profile lookup warning:", (err as Error).message);
  }

  const body = await req.json().catch(() => null);
  if (!body) return errorResponse("Invalid JSON payload.", 400);

  if ("username" in body) {
    return errorResponse("Username cannot be changed.", 400, { code: "username_immutable" });
  }

  let displayName = current?.display_name || "You";
  let avatarHue = Number(current?.avatar_hue || 35);
  let avatarUrl = current?.avatar_url || null;
  let examKey = current?.exam_key || "jee-main-2027-jan";
  let examDate = current?.exam_date || "2027-01-21";
  let dailyGoalH = Number(current?.daily_goal_h || 8);
  let qTarget = Number(current?.q_target || 50);
  let statsHidden = Boolean(current?.stats_hidden ?? false);
  let subjects = normalizeSubjects(current?.subjects);

  if (body.displayName !== undefined) {
    const dv = validateDisplayName(body.displayName);
    if (!dv.valid) return errorResponse(dv.error || "Invalid display name.", 400);
    displayName = body.displayName.trim();
  }

  if (body.avatarHue !== undefined) {
    const hv = validateAvatarHue(body.avatarHue);
    if (!hv.valid) return errorResponse(hv.error || "Invalid avatar hue.", 400);
    avatarHue = body.avatarHue;
  }

  if (body.avatarUrl !== undefined) {
    if (body.avatarUrl !== null && typeof body.avatarUrl !== "string") {
      return errorResponse("Invalid avatar url.", 400);
    }
    avatarUrl = body.avatarUrl;
  }

  if (body.examKey !== undefined) {
    if (typeof body.examKey !== "string" || body.examKey.length < 1 || body.examKey.length > 50) {
      return errorResponse("Invalid exam key.", 400);
    }
    examKey = body.examKey.trim();
  }

  if (body.examDate !== undefined) {
    if (body.examDate === null) {
      examDate = null;
    } else if (isValidISODate(body.examDate)) {
      examDate = body.examDate;
    } else {
      return errorResponse("Invalid exam date (expected YYYY-MM-DD or null).", 400);
    }
  }

  if (body.dailyGoalH !== undefined) {
    const g = Number(body.dailyGoalH);
    if (isNaN(g) || g < 1 || g > 24) {
      return errorResponse("Daily goal hours must be between 1 and 24.", 400);
    }
    dailyGoalH = g;
  }

  if (body.qTarget !== undefined) {
    const qt = Number(body.qTarget);
    if (!Number.isInteger(qt) || qt < 1 || qt > 1000) {
      return errorResponse("Daily question target must be an integer between 1 and 1000.", 400);
    }
    qTarget = qt;
  }

  if (body.statsHidden !== undefined) {
    if (typeof body.statsHidden !== "boolean") {
      return errorResponse("statsHidden must be a boolean.", 400);
    }
    statsHidden = body.statsHidden;
  }

  if (body.subjects !== undefined) {
    const sv = validateSubjects(body.subjects);
    if (!sv.valid || !sv.subjects) {
      return errorResponse(sv.error || "Invalid subjects.", 400);
    }
    subjects = sv.subjects;
  }

  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      const sql = db();
      const updated = await sql.query(
        `update gh_profiles set
          display_name = $1,
          avatar_hue = $2,
          avatar_url = $3,
          exam_key = $4,
          exam_date = $5,
          daily_goal_h = $6,
          q_target = $7,
          stats_hidden = $8,
          subjects = $9::jsonb
        where user_id = $10
        returning *`,
        [
          displayName,
          avatarHue,
          avatarUrl,
          examKey,
          examDate,
          dailyGoalH,
          qTarget,
          statsHidden,
          JSON.stringify(subjects),
          userId,
        ]
      );
      if (updated.length) {
        invalidateAllUserCaches(userId);
        return jsonResponse({ profile: mapProfileRow(updated[0]) });
      }
    }
  } catch (err) {
    console.warn("[api/gh/me] Profile patch warning:", (err as Error).message);
  }

  // Dev in-memory store update
  const devProf = await syncDevProfileFromClerk(userId);
  if (body.displayName !== undefined) devProf.displayName = displayName;
  if (body.avatarHue !== undefined) devProf.avatarHue = avatarHue;
  if (body.avatarUrl !== undefined) devProf.avatarUrl = avatarUrl;
  if (body.examKey !== undefined) devProf.examKey = examKey;
  if (body.examDate !== undefined) devProf.examDate = examDate ? String(examDate).slice(0, 10) : null;
  if (body.dailyGoalH !== undefined) devProf.dailyGoalH = dailyGoalH;
  if (body.qTarget !== undefined) devProf.qTarget = qTarget;
  if (body.statsHidden !== undefined) devProf.statsHidden = statsHidden;
  if (body.subjects !== undefined) devProf.subjects = subjects;

  return jsonResponse({
    profile: devProf,
  });
}
