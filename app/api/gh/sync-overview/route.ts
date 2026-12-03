import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import { requireAuthUser, jsonResponse } from "@/lib/gh/http";
import { getStudyDay, getPeriodRange, isCapExceeded, focSecs } from "@/lib/gh/rules";
import { getDevStore, isDbConfigured } from "@/lib/gh/devStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireAuthUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { userId } = authResult;

  const currentStudyDay = getStudyDay();

  let todaySec = 0;
  let todayQuestions = 0;
  let dailyGoalH: number | null = null;
  let qTarget: number | null = null;
  let streak = 0;
  const history: Record<string, { min: number; q: number }> = {};

  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await ensureSchema();
      const sql = db();

      // 1. Saved session seconds for today
      const todaySaved = await sql`
        select coalesce(sum(counted_seconds), 0) as total
        from gh_sessions
        where user_id = ${userId} and study_day = ${currentStudyDay} and status = 'saved'
      `;
      todaySec = Number(todaySaved[0]?.total || 0);

      // 2. Active running session focus seconds
      const running = await sql`
        select id, mode, pomo, started_at
        from gh_sessions
        where user_id = ${userId} and status = 'running'
      `;
      if (running.length > 0) {
        const s = running[0];
        const elapsed = Math.max(0, (Date.now() - new Date(s.started_at).getTime()) / 1000);
        if (!isCapExceeded(elapsed)) {
          const liveFocus = Math.floor(
            s.mode === "pomo" && s.pomo ? focSecs(elapsed, s.pomo) : elapsed
          );
          todaySec += liveFocus;
        }
      }

      // 3. Questions today
      const qRow = await sql`
        select n from gh_questions
        where user_id = ${userId} and study_day = ${currentStudyDay}
      `;
      if (qRow.length > 0) {
        todayQuestions = Number(qRow[0].n || 0);
      }

      const profileGoals = await sql`
        select daily_goal_h, q_target from gh_profiles where user_id = ${userId}
      `;
      if (profileGoals.length > 0) {
        dailyGoalH = Number(profileGoals[0].daily_goal_h);
        qTarget = Number(profileGoals[0].q_target);
      }

      // 4. Streak calculation
      const distinctDays = await sql`
        select distinct study_day
        from gh_sessions
        where user_id = ${userId} and status = 'saved'
        order by study_day desc
        limit 60
      `;
      const studiedDates = new Set(distinctDays.map((d: any) => String(d.study_day).slice(0, 10)));
      if (todaySec > 0) studiedDates.add(currentStudyDay);

      let checkDate = new Date(`${currentStudyDay}T00:00:00.000Z`);
      if (!studiedDates.has(checkDate.toISOString().slice(0, 10))) {
        checkDate = new Date(checkDate.getTime() - 86400000);
      }
      while (studiedDates.has(checkDate.toISOString().slice(0, 10))) {
        streak++;
        checkDate = new Date(checkDate.getTime() - 86400000);
      }

      // 5. History for past 14 days
      const pastSessions = await sql`
        select study_day, coalesce(sum(counted_seconds), 0) as total_sec
        from gh_sessions
        where user_id = ${userId} and status = 'saved'
          and study_day >= current_date - interval '14 days'
        group by study_day
      `;
      for (const r of pastSessions) {
        const d = String(r.study_day).slice(0, 10);
        history[d] = { min: Math.round(Number(r.total_sec || 0) / 60), q: 0 };
      }

      const pastQuestions = await sql`
        select study_day, n
        from gh_questions
        where user_id = ${userId}
          and study_day >= current_date - interval '14 days'
      `;
      for (const r of pastQuestions) {
        const d = String(r.study_day).slice(0, 10);
        if (!history[d]) history[d] = { min: 0, q: 0 };
        history[d].q = Number(r.n || 0);
      }
    } else {
      const store = getDevStore();
      const profile = store.profiles.get(userId);
      if (profile) {
        dailyGoalH = profile.dailyGoalH;
        qTarget = profile.qTarget;
      }
      for (const s of store.sessions) {
        if (s.userId === userId && s.status === "saved") {
          if (s.studyDay === currentStudyDay) {
            todaySec += s.countedSeconds;
          }
          if (!history[s.studyDay]) history[s.studyDay] = { min: 0, q: 0 };
          history[s.studyDay].min += Math.round(s.countedSeconds / 60);
        } else if (s.userId === userId && s.status === "running") {
          const elapsed = Math.max(0, (Date.now() - new Date(s.startedAt).getTime()) / 1000);
          if (!isCapExceeded(elapsed)) {
            todaySec += Math.floor(s.mode === "pomo" && s.pomo ? focSecs(elapsed, s.pomo) : elapsed);
          }
        }
      }
      todayQuestions = store.questions.get(`${userId}:${currentStudyDay}`) ?? 0;
      if (todaySec > 0) streak = 1;
    }
  } catch (err) {
    console.warn("[api/gh/sync-overview] Error:", (err as Error).message);
  }

  const todayMinutes = Math.round(todaySec / 60);

  // Ensure current study day is reflected in history
  history[currentStudyDay] = {
    min: todayMinutes,
    q: todayQuestions,
  };

  return jsonResponse({
    todayMinutes,
    todayQuestions,
    dailyGoalH,
    qTarget,
    streak,
    history,
    currentStudyDay,
  });
}
