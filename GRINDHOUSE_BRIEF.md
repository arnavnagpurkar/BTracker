# Grindhouse: build brief for the BTracker repo

*Instructions for the coding agent that will build Grindhouse. Prepared 21 November 2026. Place this file at the repo root as `GRINDHOUSE_BRIEF.md`, and the prototype at `prototype/grindhouse-v4.html`.*

## 1. Your role and how to work

You are a senior full-stack engineer (Next.js App Router, TypeScript, Postgres, Clerk). You will build **Grindhouse**, a social study-time tracker for JEE students, inside an existing, working Next.js app called BTracker, and serve it at `/grindhouse`. This brief holds everything you need: the idea, the starting code, the rules, the data, the API, every screen and the order of work. You need no other context.

You were given two things: this repo (a fresh, working copy of BTracker) and `prototype/grindhouse-v4.html`, a clickable prototype of the finished look and behaviour (section 4).

**Working protocol (follow it strictly)**

1. Read this whole brief first, then the repo files named in section 3.
2. Work on **one build step at a time** (section 10). Before writing code for a step, post a short plan (files you will create or change, risks, anything unclear) and wait for the owner's approval.
3. When a step is done, **stop**. Do not start the next step until the owner says so.
4. Keep a file `PROGRESS.md` at the repo root. After every step add: what changed, how you verified it, what you could not verify, and open issues.
5. Never change existing BTracker behaviour. The tracker at `/`, `/tracker`, `/api/state`, sign-in, sign-up and the `states` table must keep working exactly as they do now. Only touch an existing file when this brief says to.
6. Do not add dependencies without asking first, and say why you need them.
7. Do not commit or push. The owner commits after checking each step.
8. Never read out, print, edit or commit `.env.local` or any secret.
9. If the brief conflicts with the repo, or something is unclear, say so instead of guessing. Decide small details yourself and record the decision in `PROGRESS.md`.
10. Never claim you ran or tested something you did not. Report failures plainly.
11. Use your own judgement and creativity to make the experience polished (section 9). The prototype is the reference, not a ceiling.

## 2. What you are building

**Grindhouse** is a study-time tracker with a social side, for students preparing for JEE Main and JEE Advanced (the Indian engineering entrance exams).

- A student starts a timer for a subject (Physics, Chemistry, Maths or Mock Test), studies, and stops it. The time is saved on the server and appears on a public leaderboard that ranks everyone by hours studied.
- Students can optionally join one small private study group. Members see who is studying or idle right now, nudge each other, and chat (never while their own timer is running).
- Every student gets personal statistics, a daily question counter, an exam countdown and a daily motivational quote.
- It is public: anyone can sign up through Clerk. Expected load is small, at most about 300 users and usually 70 to 80 active. The free tiers of Vercel and Neon are enough, and polling is fine, so no websockets.
- Inspirations: ChaosPrep (open source, github.com/SvalTech/chaos: a JEE tracker with a focus timer, a study day that rolls over at a set hour, a squad of friends with live status, and an exam countdown that turns green, amber, then red) and YPT / Yeolpumta (a study-together app with live rankings and groups).
- Left out on purpose for version 1: a syllabus tracker, white noise or music, and photo sharing in chat.

## 3. The repository you were given

BTracker is the owner's personal JEE question tracker; it saves each user's progress to the cloud. Stack: Next.js 15 (App Router), React 19, TypeScript 5 (strict), Clerk (`@clerk/nextjs` 7, `@clerk/ui`) for sign-in, Neon serverless Postgres (`@neondatabase/serverless`) for data, Vercel for hosting (`npm ci`, then `npm run build`), Node 20 or newer. Upgrade nothing unless a task needs it.

```
btracker/
  app/
    api/
      state/route.ts                 old tracker cloud save (GET, PUT)
      webhooks/clerk/route.ts        Clerk webhook for user.deleted
    sign-in/[[...sign-in]]/page.tsx
    sign-up/[[...sign-up]]/page.tsx
    tracker/route.ts                 serves the generated tracker HTML
    layout.tsx                       root layout with ClerkProvider
    page.tsx                         iframe of /tracker plus Clerk UserButton
  lib/
    db.ts
    tracker.generated.ts             generated, never edit by hand
  original/tracker.html              the original single-file tracker
  patched/                           output folder of the patch script
  scripts/
    snippets/                        code injected into the tracker by the patch script
    patch-tracker.mjs
  tests/smoke.mjs
  prototype/grindhouse-v4.html       the clickable prototype (added for this task)
  GRINDHOUSE_BRIEF.md                this file (added for this task)
  .env.example  .gitignore  DEPLOYMENT.md  LICENSE  README.md
  middleware.ts  next.config.mjs  next-env.d.ts
  package.json  package-lock.json  tsconfig.json  vercel.json
```

**What the known files do**

- `package.json`: name `jee-tracker`. Scripts `patch`, `predev`, `dev`, `prebuild`, `build`, `start`, `pretest`, `test`; the `pre*` scripts run `node scripts/patch-tracker.mjs`, and `test` runs `node tests/smoke.mjs`.
- `tsconfig.json`: strict, `moduleResolution: bundler`, alias `@/*` pointing at the project root.
- `vercel.json`: framework `nextjs`, install command `npm ci`, build command `npm run build`.
- `lib/db.ts`: exports `db()`, a lazily created Neon client built from `process.env.DATABASE_URL` (lazy so `next build` works without the variable). Reuse it as is; it supports tagged-template queries and `db().query(text)`.
- `app/api/state/route.ts`: the old tracker's cloud save. Table `states(user_id text primary key, code text, version int, updated_at)`, created on first use. GET returns `{code, version}`. PUT takes `{code, baseVersion}` with optimistic concurrency and answers 409 with the current version on conflict. It has a 2-second per-user write throttle and a 2,000,000 character limit.
- `app/api/webhooks/clerk/route.ts`: verifies a Clerk webhook (`CLERK_WEBHOOK_SIGNING_SECRET`) and on `user.deleted` deletes that user's `states` row. Extend it to delete the user's Grindhouse data too (section 7).
- `app/tracker/route.ts`: a GET route handler (not a page). It returns the generated tracker HTML for signed-in users (401 otherwise) and injects `window.__USER__`.
- `app/layout.tsx`: root layout. `ClerkProvider` with the dark theme from `@clerk/ui/themes`, primary colour `#a78bfa`, sign-out redirect `/sign-in`, custom titles, and CSS that hides Clerk's footer and branding. Body background `#0e1218`.
- `app/page.tsx`: client component with a full-screen same-origin iframe of `/tracker`. Clerk's `UserButton` is drawn over an empty slot; the tracker reports the slot position with `postMessage({type:'slot', x, y})`, and clicking the button first calls `CLOUD.flushNow()` inside the iframe so unsaved progress is saved.
- `app/sign-in`, `app/sign-up`: Clerk `<SignIn />` and `<SignUp />` centred on a dark gradient.
- `scripts/patch-tracker.mjs` and `scripts/snippets/`: build the cloud-only tracker from `original/tracker.html` (the snippets are a cloud-sync object, a cloud-save dialog and a theme stylesheet).

**Read these before you start** (their contents are not described here): `middleware.ts`, `next.config.mjs`, `scripts/patch-tracker.mjs`, `tests/smoke.mjs`, `.env.example`, `README.md`, `DEPLOYMENT.md` and `original/tracker.html`.

**Old tracker data (for the import feature):** progress is stored as one text 'code' per user in `states.code`. The functions `makeCode()`, `readCode()` and `adoptCode()` in the tracker produce and read it. A parsed code has the shape `{ d: { <key>: [values...] }, h: [homework lists...] }`, and `isDone(value)` marks a solved question. Read the real functions in `original/tracker.html` before writing the importer.

**Environment variables** (confirm in `.env.example`): `DATABASE_URL` (Neon connection string), `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and optionally `CLERK_WEBHOOK_SIGNING_SECRET`. Never commit real values.

## 4. The prototype file

- `prototype/grindhouse-v4.html` is one self-contained page (HTML, CSS, vanilla JavaScript) with fake data. It shows every screen, interaction, animation and both themes. Open it in a browser first and use every button. (If you have a browser tool, open it and compare your work against it.)
- It is the visual and behavioural source of truth. Rebuild it as proper React components wired to the real API. Do not embed the HTML and do not ship any of its fake data.
- Map of the file: sections `#timer` (Focus), `#board` (Leaderboard with Global and Groups tabs), `#profile` (public profile), `#stats`, `#guide`; the chat panel `#chatp`; dialogs `#dlg` (Target and goals) and `#clk` (account manager). The left rail holds the logo, navigation, theme toggle and account button.
- Logic you can port as is: the Pomodoro maths (`phases`, `pst`, `focSecs`), the leaderboard ranking and block rendering (`ranked`, `board`, `groups`), the charts in `stats`, the guide accordion animation, and the 5-hour removal flow (`over`).
- Fake data to replace with API data: arrays `U` (users), `GR` (other groups), `QS` (quotes), `EX` (exams), and the numbers in `stats`.
- Design tokens, the logo and the motion are all in the file's CSS and markup; section 6 summarises them.

## 5. Product rules (decided; build exactly this)

**Identity**
- Every user has a unique, permanent username: lowercase letters, numbers and underscores, 3 to 20 characters, with a small reserved list (admin, grindhouse, support, you and similar). A live availability check runs while typing. Display name and picture can change later. Picture: a preset colour avatar, or an uploaded photo through Clerk.
- Clicking a username opens that person's public profile: hours (today, week, month), week rank, streak, average session, whether they are studying now. No subject breakdown. Clicking your own avatar opens the account manager (profile, security, devices, appearance).

**Timer**
- Subjects: Physics (0), Chemistry (1), Maths (2), Mock Test (3). A subject is required.
- Modes: Stop and go, and Pomodoro with user-set focus minutes, break minutes, long-break minutes and rounds (focus 1 to 180, break 1 to 60, long break 1 to 90, rounds 1 to 12; default 25, 5, 15, 4). The long break replaces the short break after the last round. Break time is not study time.
- The timer lives on the server (it stores the start time). Closing the tab, locking the phone or switching devices does not stop it. Only one running timer per person.
- A session that reaches 5 hours is deleted and not counted. The user sees a notice on their next visit.
- Manual logs can be added and deleted. They count in personal stats only, never on the global board or in groups.
- The study day resets at 3 AM, in fixed India time (UTC+5:30) for version 1. A session counts for the study day it started on.
- A daily question counter (+ and minus) with a target (default 50), a daily hour goal (default 8), and an exam countdown. Exam choices (key, placeholder date, editable by the user): `jee-main-2027-jan` 2027-01-21, `jee-main-2027-apr` 2027-04-01, `jee-adv-2027` 2027-05-17, `jee-main-2028-jan` 2028-01-21, `jee-adv-2028` 2028-05-14, or a custom date. The dates are placeholders until officially announced. The countdown number is green over 100 days, amber from 30 to 100, red under 30.

**Leaderboard**
- Global tab: one list ranked by hours with Today, This week (Monday start) and This month. Only live timer time counts, and a running session adds its time so far. A blinking green dot in front of the name means studying right now. Do not sort by studying status.
- Groups tab: your own group's members as blocks (avatar, name, 'Studying Physics, 38 min' with a green dot, or 'Idle, 12 min ago' with a Nudge button, plus hours today). Other groups are listed ranked by total hours with their members hidden.

**Groups and chat**
- Groups are optional and private. Maximum 25 members. A person is in at most one group and must leave before joining another.
- Joining: with an invite code (format `GH-` plus four characters, for example `GH-7K2Q`), or by accepting an invitation. Only the group admin (the creator) can invite, by username. Nobody can send a join request to an admin. An invitation cannot be sent to someone already in a group and expires after 7 days.
- The admin can invite, remove members, change the invite code, rename the group and delete it.
- Chat: text, emoji reactions and nudges. It opens in a panel docked on the right that pushes the main content over and stays open while the user navigates. Starting the timer closes it, and while the timer runs it cannot be opened: show 'Chat can't open while you're studying. Stop the timer first.' The server enforces this too.

**Personal stats (private)**
Daily hours against goal; week and month trends; time per subject; questions against target; streak; consistency (days studied in the last 30); average and longest session; questions per hour; best study window; a 12-week calendar heatmap; personal records; rank history; a subject-balance alert ('Chemistry is well below Maths this week'); a weekly report card.

**Other**
- Daily quote about hard work, the same for everyone on a study day, changing at 3 AM. Prepare at least 60 short quotes, about half original and half famous. A famous quote shows the person's name (verify every attribution). An original quote shows no credit line at all.
- Import the user's old BTracker progress (section 9).
- A one-time popup on the main BTracker site inviting users to try Grindhouse, plus a permanent Grindhouse button in the main tracker's top bar.
- Dark theme by default with a light option (pure white). Remember the choice. Installable on phones (PWA).

## 6. Architecture and where things go

**Merge plan.** Grindhouse is a self-contained feature added next to the old tracker, never inside its generated HTML.

```
app/grindhouse/layout.tsx          shell: sidebar, top bar (quote and countdown), chat dock, theme
app/grindhouse/page.tsx            Focus (timer)
app/grindhouse/leaderboard/page.tsx
app/grindhouse/stats/page.tsx
app/grindhouse/guide/page.tsx
app/grindhouse/u/[username]/page.tsx   public profile
app/grindhouse/welcome/page.tsx    first-run onboarding
app/api/gh/...                     every Grindhouse API route (section 8)
components/gh/                     UI components
lib/gh/                            rules.ts (pure logic), schema.ts, http.ts, queries
tests/gh-*.test.mjs                unit tests for the pure logic
public/gh/                         manifest.webmanifest and icons
```

- **Clerk once:** the root layout already provides `ClerkProvider`. Do not add another. Use `auth()` on the server and Clerk's hooks and components on the client.
- **Protection:** update `middleware.ts` so `/grindhouse(.*)` and `/api/gh(.*)` require sign-in while all existing rules stay. A signed-in user without a profile is redirected to `/grindhouse/welcome`.
- **Styling:** the root layout paints a dark body (`#0e1218`). Grindhouse's own layout paints its own full-screen background and scopes all CSS under one root class, so the old tracker is unaffected.
- **Design tokens.** Dark (default): background `#09090b`, text `#fafafa`, muted `#a1a1aa`, live green `#22c55e`, glass panel `rgba(255,255,255,.045)` with a hairline edge `rgba(255,255,255,.09)`. Light: background `#ffffff`, text `#0f1220`, muted `#5f6b85`, live green `#16a34a`. Subject colours in both: Physics `#f43f5e`, Chemistry `#f59e0b`, Maths `#3b82f6`, Mock Test `#8b5cf6`. Font Geist. Panels are translucent gradients with a soft shadow, and a slow ambient glow drifts in the background. Store the theme choice in `localStorage` as `gh-theme`, set it as `data-theme` on the root, and default to dark.
- **Layout:** a slim icon sidebar on the left that expands to show labels, the wordmark and the user's picture, name and username; a top bar with the quote and the exam countdown; the chat panel docked on the right (it narrows the main content instead of covering it); a floating bottom bar on phones. Use container-aware layouts so pages adapt when the sidebar or chat takes room. Respect safe-area insets.
- **Motion:** page and card entrance, growing chart bars, sweeping rings, a glowing timer ring while running, a blinking live dot, hover lifts, press feedback, animated dialogs and toasts, a smooth guide accordion. Everything off under `prefers-reduced-motion`.
- **Logo:** a house outline with a flame inside, on a rose-to-amber gradient rounded square (copy the SVG from the prototype). Reuse it for the favicon, PWA icons and the wordmark.
- **Time:** the server clock decides every time that counts. The browser draws the clock from `startedAt` and the offset to `serverNow`, and never sends a duration.
- **Freshness (polling):** timer state on load, on window focus and when the tab becomes visible; leaderboard and group status every 30 seconds; chat every 4 seconds while the panel is open.
- **PWA:** a web manifest, icons, a minimal service worker for installability, and an offline banner.

## 7. Data model

Create tables with an idempotent `ensureSchema()` that runs once per server instance (run each statement with `db().query(...)`). Never alter the existing `states` table. A study day is `(timestamp + 5h30m - 3h)` as a UTC date; compute it in code with one tested helper.

```sql
create table if not exists gh_profiles (
  user_id text primary key,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null,
  avatar_hue smallint not null default 35,
  avatar_url text,
  exam_key text not null default 'jee-main-2027-jan',
  exam_date date,
  daily_goal_h numeric(4,1) not null default 8,
  q_target int not null default 50,
  created_at timestamptz not null default now());
create table if not exists gh_sessions (
  id bigserial primary key,
  user_id text not null,
  subject smallint not null check (subject between 0 and 3),
  mode text not null check (mode in ('free','pomo')),
  pomo jsonb,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  counted_seconds int,
  study_day date,
  status text not null default 'running' check (status in ('running','saved','discarded')));
create unique index if not exists gh_sessions_one_running on gh_sessions (user_id) where status = 'running';
create index if not exists gh_sessions_saved_day on gh_sessions (study_day, user_id) where status = 'saved';
create table if not exists gh_notices (id bigserial primary key, user_id text not null, kind text not null,
  body text not null, created_at timestamptz not null default now(), seen boolean not null default false);
create table if not exists gh_manual_logs (id bigserial primary key, user_id text not null,
  subject smallint not null check (subject between 0 and 3), seconds int not null check (seconds between 60 and 43200),
  study_day date not null, created_at timestamptz not null default now());
create table if not exists gh_questions (user_id text not null, study_day date not null,
  n int not null default 0 check (n >= 0), primary key (user_id, study_day));
create table if not exists gh_groups (id bigserial primary key,
  name text not null check (char_length(name) between 2 and 30), code text not null unique,
  admin_id text not null, created_at timestamptz not null default now());
create table if not exists gh_group_members (user_id text primary key,
  group_id bigint not null references gh_groups(id) on delete cascade, joined_at timestamptz not null default now());
create table if not exists gh_invites (id bigserial primary key,
  group_id bigint not null references gh_groups(id) on delete cascade, from_user text not null, to_user text not null,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired','cancelled')),
  created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '7 days');
create unique index if not exists gh_invites_one_pending on gh_invites (group_id, to_user) where status = 'pending';
create table if not exists gh_messages (id bigserial primary key,
  group_id bigint not null references gh_groups(id) on delete cascade, user_id text not null,
  body text not null check (char_length(body) between 1 and 500), created_at timestamptz not null default now());
create index if not exists gh_messages_group on gh_messages (group_id, id);
create table if not exists gh_reactions (message_id bigint not null references gh_messages(id) on delete cascade,
  user_id text not null, emoji text not null check (char_length(emoji) <= 8), primary key (message_id, user_id, emoji));
create table if not exists gh_nudges (id bigserial primary key, from_user text not null, to_user text not null,
  created_at timestamptz not null default now());
create table if not exists gh_reports (id bigserial primary key, reporter text not null, target_user text,
  message_id bigint, reason text not null, created_at timestamptz not null default now());
create table if not exists gh_flags (user_id text primary key, popup_seen_at timestamptz);
create table if not exists gh_imports (user_id text primary key, solved_total int not null,
  imported_at timestamptz not null default now());
```

**Invariants (enforce in the database or in a transaction, never only in the browser)**

- One running timer per person: the partial unique index above.
- One group per person: `gh_group_members.user_id` is the primary key. Maximum 25 members: lock the group row (`select ... for update`) while joining or accepting.
- Invite codes: `GH-` plus four characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no look-alikes), unique. Regenerating a code makes the old one stop working.
- Invitations expire after 7 days: treat `expires_at < now()` as expired when read.
- Chat is refused while the sender's timer runs (409 `studying`), for both reading and writing.
- Nudges: only to an idle member of your own group, at most one per pair every 10 minutes.
- Messages: plain text, 1 to 500 characters, always rendered escaped, newest 200 kept per group.
- Manual logs: 60 seconds to 12 hours; personal stats only.
- The Clerk `user.deleted` webhook deletes that user's rows in every `gh_` table and their `states` row.

## 8. API contract

Every route requires sign-in (401 otherwise), validates and bounds all input, returns JSON with `cache-control: no-store`, and never trusts a time or duration from the browser. Group routes check membership first.

| Route | Body or query | Success | Notable errors |
| --- | --- | --- | --- |
| `GET /api/gh/me` | optional `?check=name` | `{profile}` or `{profile:null}`; with check: `{available, error}` | none |
| `POST /api/gh/me` | `{username, displayName, avatarHue?}` | 201 `{profile}` | 400 invalid, 409 taken or exists |
| `PATCH /api/gh/me` | any of `displayName, avatarHue, avatarUrl, examKey, examDate, dailyGoalH, qTarget` (never username) | `{profile}` | 400, 404 no_profile |
| `GET /api/gh/timer` | none | `{running, todaySeconds, notices, serverNow}` | none |
| `POST /api/gh/timer` | `{action:'start', subject, mode, pomo?}` or `{action:'stop'}` | 201 `{running}`, `{saved, seconds}` or `{discarded:true}` | 403 no_profile, 409 already_running or not_running |
| `POST /api/gh/notices` | `{ids}` | `{ok}` | none |
| `GET /api/gh/leaderboard` | `?period=` d, w or m | `{rows:[{rank, username, displayName, avatarHue, avatarUrl, seconds, live, isMe}], start, end, serverNow}` | none |
| `GET /api/gh/users/[username]` | none | `{username, displayName, avatarHue, avatarUrl, live, today, week, month, weekRank, streak, avgSessionSeconds, inMyGroup}` | 404 |
| `GET /api/gh/groups/mine` | none | `{group:null}` or `{group:{id, name, code (admin only), isAdmin, members:[{username, displayName, avatarHue, avatarUrl, isAdmin, live, subject, studyingSeconds, idleMinutes, todaySeconds}]}}` | none |
| `POST /api/gh/groups` | `{name}` | 201 `{group}` | 400, 409 already_in_group |
| `POST /api/gh/groups/join` | `{code}` | `{group}` | 404 bad_code, 409 already_in_group or group_full |
| `POST /api/gh/groups/leave` | none | `{ok}` | 409 admin_must_transfer (see section 13) |
| `PATCH /api/gh/groups/mine` | `{name?, regenerateCode?}` | `{group}` | 403 not_admin |
| `DELETE /api/gh/groups/mine` | none | `{ok}` | 403 not_admin |
| `POST /api/gh/groups/mine/remove` | `{username}` | `{ok}` | 403, 404 |
| `GET /api/gh/groups/ranking` | `?period=` d, w or m | `{groups:[{name, members, seconds}]}` (other groups only) | none |
| `POST /api/gh/groups/invites` | `{username}` | 201 `{invite}` | 403, 404 no_user, 409 already_in_group or already_invited |
| `DELETE /api/gh/groups/invites/[id]` | none | `{ok}` | 403, 404 |
| `GET /api/gh/invites` | none | `{invites:[{id, groupName, fromUsername, expiresAt}]}` | none |
| `POST /api/gh/invites/[id]` | `{action}` accept or decline | `{group}` or `{ok}` | 404, 409 already_in_group, group_full or expired |
| `GET /api/gh/chat` | `?after=id` | `{messages:[{id, username, displayName, avatarHue, body, createdAt, reactions}]}` | 403 not_in_group, 409 studying |
| `POST /api/gh/chat` | `{body}` | 201 `{message}` | 400, 409 studying, 429 |
| `POST /api/gh/chat/[id]/react` | `{emoji}` (toggles) | `{reactions}` | 409 studying |
| `POST /api/gh/nudge` | `{username}` | `{ok}` | 409 target_not_idle, 429 |
| `POST /api/gh/report` | `{username?, messageId?, reason}` | `{ok}` | 400 |
| `GET /api/gh/logs`, `POST /api/gh/logs`, `DELETE /api/gh/logs/[id]` | POST `{subject, seconds, day?}` | list, 201 `{log}`, `{ok}` | 400 |
| `GET /api/gh/questions`, `POST /api/gh/questions` | GET `?day=`; POST `{delta}` of 1 or -1 | `{day, n}` | 400 |
| `GET /api/gh/stats` | none | personal stats shaped for the Stats page (section 9) | none |
| `GET /api/gh/quote` | none | `{text, by, day}` (`by` is null for original lines) | none |
| `GET /api/gh/import`, `POST /api/gh/import` | none | `{imported, solvedTotal}` | 404 no_old_data |
| `GET /api/gh/popup`, `POST /api/gh/popup` | POST `{seen:true}` | `{seen}` | none |

The timer's start and stop rules: start fails if a session already runs; stop computes the outcome from the database clock: if elapsed is 5 hours or more, mark the session discarded, add a notice ('Your last session ran past 5 hours, so it was removed and none of it was counted.') and return `{discarded:true}`; otherwise save `counted_seconds` (Pomodoro counts focus phases only) and the start's study day. A running session found over the cap on any read is discarded the same way. The leaderboard adds a running session's time so far to its owner's total.

## 9. Screens and flows

The prototype shows every screen; this list is the checklist.

- **Welcome (first run):** four steps: choose a username (live availability and rules), display name and picture, pick the exam and daily hour goal, then optionally join a group by code. Finishing creates the profile and opens Focus.
- **Focus:** the timer ring in the subject's colour, subject chips, mode switch, Pomodoro settings (disabled while running), Start and Stop buttons, the Today ring against the hour goal, the questions counter, a 'This week' chart. If a session is already running when the page loads, show it running with a Resume banner.
- **Leaderboard:** Global and Groups tabs as described in section 5. Tapping a name opens the public profile; tapping your own opens the account manager.
- **Public profile:** avatar, name, username, live status, hours cards, week rank, streak. If you are an admin and the person is not in a group, show 'Invite to my group'.
- **Stats:** the personal stats list in section 5 as KPI tiles, charts (week bars, subject donut, 12-week heatmap), the subject-balance alert, best study window, personal records and the weekly report card. Include a 'Questions solved before Grindhouse' tile when an import exists, and a manual-log list with add and delete.
- **Guide:** an animated accordion that teaches every feature in plain words (how to start a session, Pomodoro, the 5-hour rule, leaderboard, groups and chat, stats, targets, switching devices, privacy, tips, troubleshooting). Keep it accurate when behaviour changes.
- **Target and goals dialog:** exam choice and editable date, daily hour goal, daily question target.
- **Account manager:** Clerk's profile, security and devices (use Clerk's own components), plus an Appearance tab (dark or light) and the avatar picker.
- **Chat panel:** members with live status, messages, reactions, a message box, and for admins: invite code with copy, invite by username, rename, regenerate code, remove member, delete group. For non-members it shows the join and create options. Opening it while the timer runs is blocked with the message from section 5.
- **Notices:** a banner for any unseen notice, for example a removed 5-hour session, dismissed through the notices API.
- **Import old progress:** a one-time action in settings that reads the user's saved old-tracker code from `states` (read only), counts solved questions with the same logic the old tracker uses, and stores only the total in `gh_imports`. Nothing in the old data is changed. If the owner wants a deeper import, they will say so.
- **Main site additions:** in `app/page.tsx` (the iframe parent) show a one-time popup inviting the user to Grindhouse (remember it through `/api/gh/popup`), and add a permanent Grindhouse button in the top bar using the existing slot-position technique.

**Creativity and polish are part of the job.** Add every affordance a finished product has. Examples:

- **Create group** opens a popup asking for the group name (2 to 30 characters, live counter, clear validation). On success it shows the invite code with Copy and Share buttons.
- **Join group** opens a popup with a code field that formats itself as `GH-XXXX` and explains errors in plain words.
- **Confirmations** for leaving a group, removing a member and deleting a group (typing the group name to confirm a delete), with an undo toast where something can be undone.
- **Invite by username** with a live lookup and a friendly message when the person is already in a group.
- **Timer extras:** a confirm before discarding a very short session; a gentle 'still studying?' prompt near 4 hours 30 minutes (a proposal; see section 13).
- **States:** skeleton loaders, helpful empty states, an offline banner with retry, error boundaries, a toast for every action.
- **Delight, used lightly:** subtle animation (always honour reduced motion), a goal-reached celebration, streak and rank-change indicators.
- **Everywhere:** keyboard access and sensible focus order, labels for screen readers, contrast that works in both themes, safe-area padding on phones.

## 10. Build order

Do one step at a time, in this order, following the working protocol in section 1.

1. **Foundation:** `lib/gh` (pure rules with unit tests, schema, http helpers), profiles, timer, notices, leaderboard APIs. Accept when: the unit tests pass; start, stop and the 5-hour discard work from the browser console; two tabs cannot start two timers.
2. **Groups and invites:** all group routes. Accept when: the one-group rule, the 25-member cap and the 7-day expiry hold even for simultaneous requests.
3. **Chat, reactions, nudges, reports:** with the server-side studying block.
4. **The interface:** shell, theme, Welcome, Focus, Leaderboard, profiles, chat panel and dialogs, wired to the APIs.
5. **Stats, manual logs, questions, targets, quotes, Guide.**
6. **Import, the popup and button on the main site, the Clerk webhook cleanup.**
7. **Polish:** PWA, accessibility audit, performance, empty and error states, final check of both themes on a phone.

## 11. Engineering standards

- TypeScript strict, no `any` unless justified. Put every rule in pure functions (usernames, study day, period ranges, Pomodoro focus time, the 5-hour cap, invite codes) and unit-test them with Node's built-in runner (`node --test`).
- Server-authoritative: the browser never sends durations or timestamps that count toward rankings.
- Authorization on every route and on every group read. Escape all user text. Bound lengths and rates (messages, nudges, invites, name checks).
- Privacy: many users are minors. The global board shows only picture, display name, username and hours. No private details, and no chat outside groups. Provide the report button.
- Idempotent, additive migrations. No secrets in code or logs. Do not commit `.env.local`.

## 12. Testing and deployment

- Before each hand-off: `npx tsc --noEmit` and `npm run build` pass, the unit tests pass, and the old tracker at `/` still saves and loads.
- The owner works on a branch (for example `grindhouse`) so Vercel builds a preview link, and tests there with two accounts. Do not push unverified work to `main`.
- Test by hand: sign up two users, run a timer on one, watch the other's leaderboard, create and join a group, chat, confirm chat is blocked while the timer runs, let a session exceed 5 hours (shorten the cap temporarily in a test), and try both themes on a phone-sized window.

## 13. Open questions for the owner

- Picture: use Clerk's profile image, or store a separate Grindhouse avatar? (Default: Clerk's image for uploads, `avatar_hue` for presets.)
- When the group admin wants to leave: transfer admin to the member who joined earliest, or delete the group if alone? (Default: transfer.)
- Keep fixed India time for the 3 AM reset, or add per-user time zones later? (Default: fixed.)
- Add the 4 hour 30 minute 'still studying?' prompt? (Default: yes, it resets the clock on tap.)
- Browser notifications are not planned for version 1.

## 14. Definition of done

A signed-in user can pick a username, run a timer that survives closing the tab, see themselves climb a live leaderboard, optionally create or join a private group and chat when not studying, read their stats, change theme and picture, and import their old progress. Everything works on a phone, passes type-check and build, and the original tracker is untouched.
