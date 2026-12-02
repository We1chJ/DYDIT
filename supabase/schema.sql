-- DYDIT schema.  Paste this into the Supabase SQL editor and run it once.
-- Safe to re-run: everything is guarded.
--
-- NOTE: `create table if not exists` will NOT alter a table that already
-- exists.  If you ran an earlier version of this file, drop the tables first
-- and re-run:
--     drop table if exists dydit.completions, dydit.tasks, dydit.goals;

-- ---------------------------------------------------------------------------
-- dydit schema — this app's own corner of a Supabase project shared with
-- other apps. The schema must also be listed under Dashboard → Settings → API
-- → Exposed schemas, or the API will not serve it.
-- ---------------------------------------------------------------------------
create schema if not exists dydit;
grant usage on schema dydit to anon, authenticated, service_role;
alter default privileges in schema dydit grant all on tables to anon, authenticated, service_role;
alter default privileges in schema dydit grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema dydit grant all on functions to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- goals — the long-term things daily and weekly tasks feed into
--
-- A goal is not itself checkable.  Its progress is derived entirely from the
-- tasks that point at it, so "Learn Japanese" advances because you did the Anki
-- reps, not because anyone ticked the goal.
-- ---------------------------------------------------------------------------
create table if not exists dydit.goals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users on delete cascade,
  title       text not null check (length(trim(title)) between 1 and 200),
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- tasks — the templates you edit
-- ---------------------------------------------------------------------------
create table if not exists dydit.tasks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users on delete cascade,
  title       text not null check (length(trim(title)) between 1 and 500),
  -- Cadence is also the list a task appears in, and how often it resets.
  -- 'once' never resets: it is ticked one time and stays ticked.
  cadence     text not null check (cadence in ('daily','weekly','once')),
  -- Optional edge to a long-term goal.  Nulled rather than cascaded, so
  -- dropping a goal never takes its tasks (or their history) with it.
  goal_id     uuid references dydit.goals on delete set null,
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- completions — the append-only log every chart reads from
--
-- period_key is what makes recurrence work.  A daily task's key is the calendar
-- day ('2026-08-26') and a weekly task's is the ISO week ('2026-W35').
-- Paired with the unique index below, that means a task can be completed at
-- most once per period, and yesterday's tick never satisfies today.
--
-- completed_on is the local calendar day the box was ticked, stored separately
-- so the heatmap can bucket by day regardless of cadence.
-- ---------------------------------------------------------------------------
create table if not exists dydit.completions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users on delete cascade,
  task_id      uuid not null references dydit.tasks on delete cascade,
  period_key   text not null,
  completed_on date not null,
  -- Minutes since local midnight (0-1439), computed in the browser like
  -- completed_on is. created_at below is the server's UTC clock, which cannot
  -- tell you what time it was where you were standing.
  completed_minute smallint check (completed_minute between 0 and 1439),
  created_at   timestamptz not null default now(),
  unique (task_id, period_key)
);

create index if not exists tasks_user_cadence_idx
  on dydit.tasks (user_id, cadence, created_at);
create index if not exists tasks_goal_idx
  on dydit.tasks (goal_id);
create index if not exists completions_user_day_idx
  on dydit.completions (user_id, completed_on);

-- ---------------------------------------------------------------------------
-- Row Level Security — the only thing standing between accounts.
-- Without these policies an authenticated user could read every row in the
-- table, so they are not optional even for a single-user app.
-- ---------------------------------------------------------------------------
alter table dydit.goals       enable row level security;
alter table dydit.tasks       enable row level security;
alter table dydit.completions enable row level security;

drop policy if exists "own goals" on dydit.goals;
create policy "own goals" on dydit.goals
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own tasks" on dydit.tasks;
create policy "own tasks" on dydit.tasks
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own completions" on dydit.completions;
create policy "own completions" on dydit.completions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);



-- ---------------------------------------------------------------------------
-- settings — one row per person
--
-- day_start_hour is when a new day begins for you. Ticking something at 1am
-- after working through the night should count for the night before, not for
-- the day that just started, so the whole app treats "today" as beginning at
-- this hour rather than at midnight.
--
-- timezone is an IANA name captured from the browser. Nothing in the app needs
-- it today, because every date is computed client-side; it is here so that
-- anything running on a schedule later can work out which day it is for you
-- without a browser to ask.
-- ---------------------------------------------------------------------------
create table if not exists dydit.settings (
  user_id        uuid primary key references auth.users on delete cascade,
  day_start_hour smallint not null default 3
                   check (day_start_hour between 0 and 23),
  timezone       text,
  updated_at     timestamptz not null default now()
);

alter table dydit.settings enable row level security;

drop policy if exists "own settings" on dydit.settings;
create policy "own settings" on dydit.settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Upgrades for databases created before these columns existed.
--
-- `create table if not exists` above will not alter a table that is already
-- there, so anything added after the first release has to be repeated here.
-- Both statements are guarded and safe to run repeatedly.
-- ---------------------------------------------------------------------------
alter table dydit.tasks drop constraint if exists tasks_cadence_check;
alter table dydit.tasks add constraint tasks_cadence_check
  check (cadence in ('daily','weekly','once'));

alter table dydit.completions
  add column if not exists completed_minute smallint;
alter table dydit.completions drop constraint if exists completions_completed_minute_check;
alter table dydit.completions add constraint completions_completed_minute_check
  check (completed_minute is null or completed_minute between 0 and 1439);

-- ---------------------------------------------------------------------------
-- sort_order — where a task sits in its list
--
-- A fractional index, so dragging one row rewrites one row rather than
-- renumbering everything below the drop. See lib/order.ts for the arithmetic.
--
-- Nullable, because it cannot have a useful default: the right value depends on
-- what is already in the list. Nulls sort last, so a row that somehow misses
-- one lands at the bottom of its list instead of silently at the top.
-- ---------------------------------------------------------------------------
alter table dydit.tasks
  add column if not exists sort_order double precision;

-- Number the rows that predate the column, per person and per list, in the
-- order they were already being shown. Without this a first drag would have no
-- neighbours to sit between and the whole list would jump.
update dydit.tasks t
set sort_order = numbered.rn
from (
  select id,
         row_number() over (
           partition by user_id, cadence
           order by created_at, id
         ) as rn
  from dydit.tasks
) as numbered
where t.id = numbered.id
  and t.sort_order is null;

create index if not exists tasks_user_sort_idx
  on dydit.tasks (user_id, cadence, sort_order);

-- ---------------------------------------------------------------------------
-- review_seen_week — the last week whose review was actually opened
--
-- Stored per person rather than per browser so that reading the week on the
-- laptop clears the unread mark on the phone too. Null means never opened,
-- which is the right starting state: there is a week waiting.
-- ---------------------------------------------------------------------------
alter table dydit.settings
  add column if not exists review_seen_week text;

-- ---------------------------------------------------------------------------
-- tags — labels for sorting tasks into groups you can filter by
--
-- Many per task, through task_tags. Names are stored already normalised
-- (lowercase, one word — see lib/tags.ts), so the plain unique index is also a
-- case-insensitive one and "@Work" and "@work" can never become two tags.
--
-- Unlike tasks and goals, a tag is hard-deleted: it carries no history, and
-- removing it should simply take the label off every task. task_tags cascades.
--
-- task_tags carries user_id so RLS can check it without a join, and its policy
-- also insists the task and the tag are both yours — the foreign keys alone
-- would let a row point at someone else's.
-- ---------------------------------------------------------------------------
create table if not exists dydit.tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users on delete cascade,
  name       text not null check (length(name) between 1 and 30),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists dydit.task_tags (
  task_id    uuid not null references dydit.tasks on delete cascade,
  tag_id     uuid not null references dydit.tags on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, tag_id)
);

create index if not exists task_tags_tag_idx on dydit.task_tags (tag_id);

alter table dydit.tags      enable row level security;
alter table dydit.task_tags enable row level security;

drop policy if exists "own tags" on dydit.tags;
create policy "own tags" on dydit.tags
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own task_tags" on dydit.task_tags;
create policy "own task_tags" on dydit.task_tags
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from dydit.tasks t where t.id = task_id and t.user_id = auth.uid())
    and exists (select 1 from dydit.tags g where g.id = tag_id and g.user_id = auth.uid())
  );
