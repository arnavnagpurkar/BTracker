import { db } from "@/lib/db";

const SCHEMA_STATEMENTS = [
  `create table if not exists gh_profiles (
    user_id text primary key,
    username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
    display_name text not null,
    avatar_hue smallint not null default 35,
    avatar_url text,
    exam_key text not null default 'jee-main-2027-jan',
    exam_date date,
    daily_goal_h numeric(4,1) not null default 8,
    q_target int not null default 50,
    stats_hidden boolean not null default false,
    is_deleted boolean not null default false,
    subjects jsonb,
    created_at timestamptz not null default now()
  )`,
  `alter table gh_profiles add column if not exists stats_hidden boolean not null default false`,
  `alter table gh_profiles add column if not exists is_deleted boolean not null default false`,
  `alter table gh_profiles add column if not exists subjects jsonb`,
  `create table if not exists gh_sessions (
    id bigserial primary key,
    user_id text not null,
    subject smallint not null check (subject between 0 and 11),
    mode text not null check (mode in ('free','pomo')),
    pomo jsonb,
    started_at timestamptz not null default now(),
    ended_at timestamptz,
    counted_seconds int,
    study_day date,
    status text not null default 'running' check (status in ('running','saved','discarded'))
  )`,
  `do $$
  declare c record;
  begin
    for c in
      select conname
      from pg_constraint
      where conrelid = 'gh_sessions'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%subject%'
        and pg_get_constraintdef(oid) not ilike '%11%'
    loop
      execute format('alter table gh_sessions drop constraint %I', c.conname);
    end loop;
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'gh_sessions'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%subject%'
        and pg_get_constraintdef(oid) ilike '%11%'
    ) then
      alter table gh_sessions add constraint gh_sessions_subject_check check (subject between 0 and 11);
    end if;
  end $$`,
  `create unique index if not exists gh_sessions_one_running on gh_sessions (user_id) where status = 'running'`,
  `create index if not exists gh_sessions_saved_day on gh_sessions (study_day, user_id) where status = 'saved'`,
  `create table if not exists gh_notices (
    id bigserial primary key,
    user_id text not null,
    kind text not null,
    body text not null,
    created_at timestamptz not null default now(),
    seen boolean not null default false
  )`,
  `create table if not exists gh_manual_logs (
    id bigserial primary key,
    user_id text not null,
    subject smallint not null check (subject between 0 and 3),
    seconds int not null check (seconds between 60 and 43200),
    study_day date not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists gh_questions (
    user_id text not null,
    study_day date not null,
    n int not null default 0 check (n >= 0),
    btracker_n int,
    btracker_version int,
    primary key (user_id, study_day)
  )`,
  `alter table gh_questions add column if not exists btracker_n int`,
  `alter table gh_questions add column if not exists btracker_version int`,
  `create table if not exists gh_groups (
    id bigserial primary key,
    name text not null check (char_length(name) between 2 and 30),
    code text not null unique,
    admin_id text not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists gh_group_members (
    user_id text primary key,
    group_id bigint not null references gh_groups(id) on delete cascade,
    joined_at timestamptz not null default now()
  )`,
  `create table if not exists gh_messages (
    id bigserial primary key,
    group_id bigint not null references gh_groups(id) on delete cascade,
    user_id text not null,
    body text not null check (char_length(body) between 1 and 500),
    created_at timestamptz not null default now()
  )`,
  `create index if not exists gh_messages_group on gh_messages (group_id, id)`,
  `create table if not exists gh_nudges (
    id bigserial primary key,
    from_user text not null,
    to_user text not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists gh_reports (
    id bigserial primary key,
    reporter text not null,
    target_user text,
    message_id bigint,
    reason text not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists gh_flags (
    user_id text primary key,
    popup_seen_at timestamptz
  )`,
  `create table if not exists gh_imports (
    user_id text primary key,
    solved_total int not null,
    imported_at timestamptz not null default now()
  )`,
];

let schemaReady = false;
let readyPromise: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  if (schemaReady) {
    return Promise.resolve();
  }
  const url = process.env.DATABASE_URL;
  if (!url || url.includes("@host/")) {
    schemaReady = true;
    return Promise.resolve();
  }

  if (!readyPromise) {
    readyPromise = (async () => {
      try {
        const sql = db();
        for (const statement of SCHEMA_STATEMENTS) {
          await sql.query(statement);
        }
        schemaReady = true;
      } catch (err) {
        readyPromise = null;
        console.warn("[ensureSchema] Database connection warning:", (err as Error).message);
      }
    })();
  }
  return readyPromise;
}
