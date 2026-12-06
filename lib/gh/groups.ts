import {
  generateInviteCode,
  getStudyDay,
  getPeriodRange,
  isCapExceeded,
  focSecs,
  CAP_NOTICE_BODY,
  MAX_GROUP_MEMBERS,
} from "./rules";

export interface GroupMemberItem {
  username: string;
  displayName: string;
  avatarHue: number;
  avatarUrl: string | null;
  isAdmin: boolean;
  isMe?: boolean;
  live: boolean;
  subject: number | null;
  studyingSeconds: number;
  idleMinutes: number | null;
  todaySeconds: number;
  weekSeconds: number;
  monthSeconds: number;
}


export interface GroupDetails {
  id: string | number;
  name: string;
  code?: string;
  isAdmin: boolean;
  members: GroupMemberItem[];
}

export async function generateUniqueGroupCode(sql: any): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateInviteCode();
    const existing = await sql`select id from gh_groups where code = ${code}`;
    if (!existing.length) {
      return code;
    }
  }
  throw new Error("Failed to generate a unique invite code.");
}

export async function fetchGroupDetails(
  sql: any,
  groupId: string | number,
  currentUserId: string
): Promise<GroupDetails | null> {
  const groupRows = await sql`
    select id, name, code, admin_id
    from gh_groups
    where id = ${groupId}
  `;
  if (!groupRows.length) return null;

  const group = groupRows[0];
  const isAdmin = group.admin_id === currentUserId;

  const memberRows = await sql`
    select m.user_id, m.joined_at, p.username, p.display_name, p.avatar_hue, p.avatar_url
    from gh_group_members m
    join gh_profiles p on m.user_id = p.user_id
    where m.group_id = ${groupId}
    order by m.joined_at asc
  `;

  const memberUserIds = memberRows.map((r: any) => r.user_id);
  if (!memberUserIds.length) {
    return {
      id: group.id,
      name: group.name,
      ...(isAdmin ? { code: group.code } : {}),
      isAdmin,
      members: [],
    };
  }

   const currentStudyDay = getStudyDay();
  const weekRange = getPeriodRange("w");
  const monthRange = getPeriodRange("m");

  // Saved seconds today, this week, and this month per member in a single query
  const savedPeriodRows = await sql`
    select
      user_id,
      coalesce(sum(case when study_day = ${currentStudyDay} then counted_seconds else 0 end), 0) as day_total,
      coalesce(sum(case when study_day >= ${weekRange.start} and study_day <= ${weekRange.end} then counted_seconds else 0 end), 0) as week_total,
      coalesce(sum(counted_seconds), 0) as month_total
    from gh_sessions
    where user_id = any(${memberUserIds})
      and study_day >= ${monthRange.start}
      and study_day <= ${monthRange.end}
      and status = 'saved'
    group by user_id
  `;
  const savedPeriodMap = new Map<string, { day: number; week: number; month: number }>();
  for (const r of savedPeriodRows) {
    savedPeriodMap.set(r.user_id, {
      day: Number(r.day_total || 0),
      week: Number(r.week_total || 0),
      month: Number(r.month_total || 0),
    });
  }

  // Active running sessions
  const runningRows = await sql`
    select id, user_id, subject, mode, pomo, started_at
    from gh_sessions
    where user_id = any(${memberUserIds})
      and status = 'running'
  `;
  const runningMap = new Map<string, any>();
  for (const s of runningRows) {
    const elapsed = Math.max(0, (Date.now() - new Date(s.started_at).getTime()) / 1000);
    if (isCapExceeded(elapsed)) {
      // Session exceeded cap; discard it
      await sql`
        update gh_sessions
        set status = 'discarded', ended_at = now()
        where id = ${s.id}
      `;
      await sql`
        insert into gh_notices (user_id, kind, body)
        values (${s.user_id}, 'cap_exceeded', ${CAP_NOTICE_BODY})
      `;
    } else {
      runningMap.set(s.user_id, {
        ...s,
        elapsedSeconds: Math.floor(elapsed),
      });
    }
  }

  // Last ended saved session for idle time calculation
  const lastEndedRows = await sql`
    select distinct on (user_id) user_id, ended_at
    from gh_sessions
    where user_id = any(${memberUserIds})
      and status = 'saved'
      and ended_at is not null
    order by user_id, ended_at desc
  `;
  const lastEndedMap = new Map<string, Date>();
  for (const r of lastEndedRows) {
    lastEndedMap.set(r.user_id, new Date(r.ended_at));
  }

    const members: GroupMemberItem[] = memberRows.map((m: any) => {
    const isMemberAdmin = m.user_id === group.admin_id;
    const running = runningMap.get(m.user_id);
    const saved = savedPeriodMap.get(m.user_id) || { day: 0, week: 0, month: 0 };
    let todaySeconds = saved.day;
    let weekSeconds = saved.week;
    let monthSeconds = saved.month;

    let live = false;
    let subject: number | null = null;
    let studyingSeconds = 0;
    let idleMinutes: number | null = null;

    if (running) {
      live = true;
      subject = Number(running.subject);
      studyingSeconds =
        running.mode === "pomo" && running.pomo
          ? focSecs(running.elapsedSeconds, running.pomo)
          : running.elapsedSeconds;
      todaySeconds += studyingSeconds;
      weekSeconds += studyingSeconds;
      monthSeconds += studyingSeconds;
    } else {
      const lastEnded = lastEndedMap.get(m.user_id);
      if (lastEnded) {
        idleMinutes = Math.max(0, Math.floor((Date.now() - lastEnded.getTime()) / 60000));
      }
    }

    return {
      username: m.username,
      displayName: m.display_name,
      avatarHue: Number(m.avatar_hue),
      avatarUrl: m.avatar_url ?? null,
      isAdmin: isMemberAdmin,
      isMe: m.user_id === currentUserId,
      live,
      subject,
      studyingSeconds,
      idleMinutes,
      todaySeconds,
      weekSeconds,
      monthSeconds,
    };
  });

  return {
    id: group.id,
    name: group.name,
    ...(isAdmin ? { code: group.code } : {}),
    isAdmin,
    members,
  };
}
