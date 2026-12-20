-- Weekly marks grid (Admin-entered 6-week scoring).
-- Single source of truth synced between the Admin marks grid and the
-- Student Portal Marks section. Rows are only accessed through the
-- service-role APIs (api/trainees.js for admins, api/dashboard.js for
-- students reading their own marks), same pattern as gallery_photo_likes.
create table if not exists public.weekly_marks (
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  week smallint not null check (week between 1 and 6),
  task_marks smallint not null default 0 check (task_marks between 0 and 10),
  session_marks smallint not null default 0 check (session_marks between 0 and 5),
  debate_marks smallint check (debate_marks is null or debate_marks between 0 and 10),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (trainee_id, week),
  check (week = 6 or debate_marks is null)
);

alter table public.weekly_marks enable row level security;
drop policy if exists no_direct_access on public.weekly_marks;
create policy no_direct_access on public.weekly_marks for all using (false);
