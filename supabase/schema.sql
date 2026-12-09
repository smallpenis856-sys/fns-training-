-- Schema for the Online Internship Program PWA.
-- Run once in the Supabase SQL editor on a fresh project.

create extension if not exists "pgcrypto";

-- ------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key,
  role text not null default 'trainee',
  username text,
  auth_email text,
  real_email text,
  full_name text,
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ---------------------------------------------------- password vault
-- Encrypted copy of each trainee password for the Admin Officer's "Show" button.
create table if not exists public.credentials (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  encrypted_password text,
  updated_at timestamptz default now()
);

-- ------------------------------------------------------------- settings
create table if not exists public.settings (
  key text primary key,
  value text,
  updated_at timestamptz default now()
);

-- ---------------------------------------------------------------- tasks
create table if not exists public.tasks (
  id serial primary key,
  title text not null,
  description text,
  deadline timestamptz not null,
  created_by uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.task_files (
  id serial primary key,
  task_id integer not null references public.tasks(id) on delete cascade,
  file_name text,
  storage_path text,
  mime_type text,
  size_bytes bigint default 0,
  is_main boolean default false,
  created_at timestamptz default now()
);

create table if not exists public.task_assignments (
  id serial primary key,
  task_id integer not null references public.tasks(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------- submissions
create table if not exists public.submissions (
  id serial primary key,
  task_id integer not null references public.tasks(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  note text,
  is_late boolean default false,
  status text default 'submitted',
  grade text,
  feedback text,
  reviewed_at timestamptz,
  reviewed_by uuid,
  submitted_at timestamptz default now(),
  created_at timestamptz default now()
);

create table if not exists public.submission_files (
  id serial primary key,
  submission_id integer not null references public.submissions(id) on delete cascade,
  file_name text,
  mime_type text,
  size_bytes bigint default 0,
  provider text default 'supabase',
  storage_path text,
  drive_file_id text,
  drive_folder_id text,
  uploaded_at timestamptz default now()
);

-- ------------------------------------------------------ events + attendance
create table if not exists public.events (
  id serial primary key,
  type text not null,
  title text not null,
  starts_at timestamptz not null,
  message text,
  meeting_link text,
  recording_link text,
  venue text,
  map_link text,
  created_at timestamptz default now()
);

create table if not exists public.attendance (
  id serial primary key,
  event_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  status text default 'absent',
  marked_at timestamptz default now()
);

create table if not exists public.event_absence_notices (
  id serial primary key,
  event_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 180),
  submitted_at timestamptz not null default now(),
  unique (event_id, trainee_id)
);
alter table public.event_absence_notices enable row level security;

-- -------------------------------------------------------- points ledger
create table if not exists public.points_ledger (
  id serial primary key,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  source_type text not null,
  task_id integer,
  event_id integer,
  submission_id integer,
  points integer not null default 0,
  reason text,
  updated_at timestamptz default now()
);

-- ------------------------------------------------- email + activity logs
create table if not exists public.email_log (
  id serial primary key,
  dedupe_key text,
  recipient text,
  trainee_id uuid,
  subject text,
  body_html text,
  category text,
  status text default 'queued',
  error text,
  sent_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists public.activity_log (
  id serial primary key,
  actor_id uuid,
  actor_name text,
  action text not null,
  detail text,
  created_at timestamptz default now()
);

create table if not exists public.login_attempts (
  id serial primary key,
  username text not null,
  succeeded boolean default false,
  created_at timestamptz default now()
);

-- ----------------------------------------------------------- storage
-- Two private buckets. Files are only served through short-lived signed URLs.
insert into storage.buckets (id, name, public)
values ('task-files', 'task-files', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('submission-files', 'submission-files', false)
on conflict (id) do nothing;

-- ------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.credentials enable row level security;
alter table public.settings enable row level security;
alter table public.tasks enable row level security;
alter table public.task_files enable row level security;
alter table public.task_assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_files enable row level security;
alter table public.events enable row level security;
alter table public.attendance enable row level security;
alter table public.points_ledger enable row level security;
alter table public.email_log enable row level security;
alter table public.activity_log enable row level security;
alter table public.login_attempts enable row level security;

-- A trainee can only ever read their own rows.
create policy trainees_read_own_profile on public.profiles
  for select using (auth.uid() = id);
create policy trainees_read_own_submissions on public.submissions
  for select using (auth.uid() = trainee_id);
create policy trainees_read_own_submission_files on public.submission_files
  for select using (
    exists (
      select 1 from public.submissions s
      where s.id = submission_files.submission_id and s.trainee_id = auth.uid()
    )
  );
create policy trainees_read_own_attendance on public.attendance
  for select using (auth.uid() = trainee_id);
create policy trainees_read_own_points on public.points_ledger
  for select using (auth.uid() = trainee_id);
create policy trainees_read_own_assignments on public.task_assignments
  for select using (auth.uid() = trainee_id);
create policy trainees_read_assigned_tasks on public.tasks
  for select using (
    exists (
      select 1 from public.task_assignments ta
      where ta.task_id = tasks.id and ta.trainee_id = auth.uid()
    )
  );
create policy trainees_read_assigned_task_files on public.task_files
  for select using (
    exists (
      select 1 from public.task_assignments ta
      where ta.task_id = task_files.task_id and ta.trainee_id = auth.uid()
    )
  );
create policy trainees_read_events on public.events for select using (true);

-- Admin-only tables are never readable directly by a signed-in user.
create policy no_direct_access on public.credentials for all using (false);
create policy no_direct_access on public.settings for all using (false);
create policy no_direct_access on public.email_log for all using (false);
create policy no_direct_access on public.activity_log for all using (false);
create policy no_direct_access on public.login_attempts for all using (false);

-- ------------------------------------------------------------- seed data
insert into public.settings (key, value) values
  ('program_name', 'Online Internship Program'),
  ('batch_name', 'Batch 2026'),
  ('admin_email', ''),
  ('admin_whatsapp', '')
on conflict (key) do nothing;
