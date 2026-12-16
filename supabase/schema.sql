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
  roll_number text,
  batch text,
  department text,
  full_name text,
  enrollment_status text not null default 'active' check (enrollment_status in ('active', 'left', 'removed')),
  is_deleted boolean not null default false,
  is_hidden boolean not null default false,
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

create table if not exists public.portal_settings (
  key text primary key,
  value boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.portal_settings (key, value) values ('require_admin_officer_approval', true) on conflict (key) do nothing;

-- ---------------------------------------------------------------- tasks
create table if not exists public.tasks (
  id serial primary key,
  title text not null,
  description text,
  deadline timestamptz not null,
  created_by uuid,
  approval_status text not null default 'approved',
  default_points integer not null default 5 check (default_points between 0 and 5),
  send_email_on_publish boolean not null default false,
  email_sent_at timestamptz,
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
  is_late boolean not null default false,
  status text not null default 'submitted' check (status in ('pending', 'submitted', 'approved', 'rejected')),
  grade text,
  feedback text,
  reviewed_at timestamptz,
  reviewed_by uuid,
  is_historical boolean not null default false,
  historical_label text,
  awarded_points integer not null default 0 check (awarded_points between 0 and 5),
  points_awarded integer not null default 0 check (points_awarded between 0 and 5),
  points_is_custom boolean not null default false,
  submitted_at timestamptz default now(),
  created_at timestamptz default now(),
  constraint submissions_status_check check (status in ('pending', 'submitted', 'approved', 'rejected'))
);

create table if not exists public.task_submissions (
  id integer primary key references public.submissions(id) on delete cascade,
  task_id integer not null references public.tasks(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'submitted' check (status in ('pending','submitted','approved','rejected')),
  is_late boolean not null default false,
  grade text,
  points_awarded integer not null default 0 check (points_awarded between 0 and 5),
  points_is_custom boolean not null default false,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  is_historical boolean not null default false,
  submitted_at timestamptz not null default now(),
  note text,
  feedback text
);
create or replace function public.sync_task_submission_compat()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'DELETE' then delete from public.task_submissions where id=old.id; return old; end if;
  insert into public.task_submissions (id,task_id,trainee_id,status,is_late,grade,points_awarded,points_is_custom,reviewed_by,reviewed_at,is_historical,submitted_at,note,feedback)
  values (new.id,new.task_id,new.trainee_id,new.status,coalesce(new.is_late,false),new.grade,case when new.is_historical then coalesce(new.awarded_points,0) else coalesce(new.points_awarded,0) end,coalesce(new.points_is_custom,false),new.reviewed_by,new.reviewed_at,coalesce(new.is_historical,false),coalesce(new.submitted_at,now()),new.note,new.feedback)
  on conflict (id) do update set task_id=excluded.task_id,trainee_id=excluded.trainee_id,status=excluded.status,is_late=excluded.is_late,grade=excluded.grade,points_awarded=excluded.points_awarded,points_is_custom=excluded.points_is_custom,reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at,is_historical=excluded.is_historical,submitted_at=excluded.submitted_at,note=excluded.note,feedback=excluded.feedback;
  return new;
end;
$$;
drop trigger if exists submissions_sync_task_submissions on public.submissions;
create trigger submissions_sync_task_submissions after insert or update or delete on public.submissions for each row execute function public.sync_task_submission_compat();
revoke all on public.task_submissions from public, anon, authenticated;
grant select, insert, update, delete on public.task_submissions to service_role;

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
  duration text not null default '3–5 minutes',
  meeting_link text,
  send_email_on_publish boolean not null default false,
  email_sent_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists public.event_attendance (
  id uuid primary key default gen_random_uuid(),
  event_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  attended boolean not null default false,
  points_awarded integer not null default 0 check (points_awarded in (0, 5)),
  marked_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (event_id, trainee_id)
);
create table if not exists public.session_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  attended boolean not null default false,
  points_awarded integer not null default 0 check (points_awarded in (0, 5)),
  marked_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (session_id, trainee_id)
);
create table if not exists public.speech_scores (
  id uuid primary key default gen_random_uuid(),
  speech_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  points_awarded integer not null default 0 check (points_awarded between 0 and 5),
  notes text,
  marked_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (speech_id, trainee_id)
);

create table if not exists public.attendance (
  id serial primary key,
  event_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  status text default 'absent',
  marked_at timestamptz default now()
);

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
alter table public.portal_settings enable row level security;
alter table public.tasks enable row level security;
alter table public.task_files enable row level security;
alter table public.task_assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_files enable row level security;
alter table public.events enable row level security;
alter table public.attendance enable row level security;
alter table public.event_attendance enable row level security;
alter table public.session_attendance enable row level security;
alter table public.speech_scores enable row level security;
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
create policy no_direct_access on public.portal_settings for all using (false);
create policy authenticated_read_approval_setting on public.portal_settings for select to authenticated using (key = 'require_admin_officer_approval');
create policy admins_update_approval_setting on public.portal_settings for update to authenticated
  using (key = 'require_admin_officer_approval' and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.is_deleted))
  with check (key = 'require_admin_officer_approval' and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.is_deleted));
grant select, update on public.portal_settings to authenticated;
create policy no_direct_access on public.email_log for all using (false);
create policy no_direct_access on public.activity_log for all using (false);
create policy no_direct_access on public.login_attempts for all using (false);

-- ------------------------------------------------------------- seed data
insert into public.settings (key, value) values
  ('program_name', 'E Training Program'),
  ('batch_name', 'Batch 2026'),
  ('admin_email', ''),
  ('admin_whatsapp', '')
on conflict (key) do nothing;
-- Make one submission final per trainee/task. File payload remains available to
-- trusted server/admin code, but authenticated trainees have no direct file access.
create or replace function public.prevent_submission_payload_changes()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if auth.role() = 'authenticated' then
      raise exception 'Submitted assignments are locked';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.task_id is distinct from old.task_id
      or new.trainee_id is distinct from old.trainee_id
      or new.note is distinct from old.note
      or new.is_late is distinct from old.is_late
      or new.submitted_at is distinct from old.submitted_at then
      raise exception 'Submitted assignment payload is immutable';
    end if;
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext(new.task_id::text || ':' || new.trainee_id::text));
  if exists (
    select 1 from public.submissions s
    where s.task_id = new.task_id and s.trainee_id = new.trainee_id
  ) then
    raise exception 'This assignment has already been submitted and is locked';
  end if;
  return new;
end;
$$;

drop trigger if exists lock_submission_payload on public.submissions;
create trigger lock_submission_payload
before insert or update or delete on public.submissions
for each row execute function public.prevent_submission_payload_changes();

drop trigger if exists lock_submission_file_payload on public.submission_files;
create or replace function public.prevent_submission_file_changes()
returns trigger language plpgsql as $$
begin
  if auth.role() = 'authenticated' then
    raise exception 'Submitted assignment files are locked';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger lock_submission_file_payload
before update or delete on public.submission_files
for each row execute function public.prevent_submission_file_changes();

-- Column-level grants let a logged-in trainee read only a non-sensitive status
-- projection. The application API uses its server-side service role for review.
revoke select on public.submissions from authenticated;
grant select (id, task_id, status, is_late, grade, submitted_at, reviewed_at)
  on public.submissions to authenticated;
revoke select on public.submission_files from authenticated;

-- Preserve only the trainee's own safe status rows; no direct write policies exist.
drop policy if exists trainees_read_own_submission_files on public.submission_files;
alter table public.profiles
  add column if not exists roll_number text,
  add column if not exists batch text,
  add column if not exists department text;

create or replace function public.prevent_trainee_academic_detail_updates()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' and (
    new.roll_number is distinct from old.roll_number
    or new.batch is distinct from old.batch
    or new.department is distinct from old.department
    or new.real_email is distinct from old.real_email
  ) then
    raise exception 'Academic details are managed by the Admin Officer';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_trainee_academic_details on public.profiles;
create trigger protect_trainee_academic_details
before update on public.profiles
for each row execute function public.prevent_trainee_academic_detail_updates();

-- Two-Officer approval and email-delivery state for content creation.
alter table public.profiles add column if not exists officer_slot smallint;
create unique index if not exists profiles_unique_officer_slot on public.profiles(officer_slot) where officer_slot in (1,2);
alter table public.tasks
  add column if not exists officer_1_id uuid references public.profiles(id),
  add column if not exists officer_1_status text not null default 'pending',
  add column if not exists officer_1_comment text,
  add column if not exists officer_1_reviewed_at timestamptz,
  add column if not exists officer_2_id uuid references public.profiles(id),
  add column if not exists officer_2_status text not null default 'pending',
  add column if not exists officer_2_comment text,
  add column if not exists officer_2_reviewed_at timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists rejected_by_name text,
  add column if not exists send_email_on_publish boolean not null default false,
  add column if not exists email_sent_at timestamptz;
alter table public.events
  add column if not exists speaker_name text,
  add column if not exists created_by uuid references public.profiles(id),
  add column if not exists approval_status text not null default 'approved',
  add column if not exists officer_1_id uuid references public.profiles(id),
  add column if not exists officer_1_status text not null default 'pending',
  add column if not exists officer_1_comment text,
  add column if not exists officer_1_reviewed_at timestamptz,
  add column if not exists officer_2_id uuid references public.profiles(id),
  add column if not exists officer_2_status text not null default 'pending',
  add column if not exists officer_2_comment text,
  add column if not exists officer_2_reviewed_at timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists rejected_by_name text,
  add column if not exists send_email_on_publish boolean not null default false,
  add column if not exists email_sent_at timestamptz;

-- Enrollment state controls future recipients and is exposed to authenticated
-- leaderboard readers through a narrow projection rather than profile rows.
alter table public.profiles
  add column if not exists enrollment_status text not null default 'active';
alter table public.profiles
  add column if not exists leaderboard_hidden boolean not null default false;
alter table public.profiles
  drop constraint if exists profiles_enrollment_status_check;
alter table public.profiles
  add constraint profiles_enrollment_status_check
  check (enrollment_status in ('active', 'left', 'removed'));
update public.profiles set enrollment_status = 'removed'
  where is_deleted = true and enrollment_status <> 'removed';

create or replace function public.is_admin_profile()
returns boolean
language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'); $$;
drop policy if exists admins_update_profiles on public.profiles;
create policy admins_update_profiles on public.profiles
  for update to authenticated using (public.is_admin_profile())
  with check (public.is_admin_profile());
create policy trainees_read_own_event_attendance on public.event_attendance for select to authenticated using (trainee_id = auth.uid() or public.is_admin_profile());
create policy admins_manage_event_attendance on public.event_attendance for all to authenticated using (public.is_admin_profile()) with check (public.is_admin_profile());
create policy trainees_read_own_session_attendance on public.session_attendance for select to authenticated using (trainee_id = auth.uid() or public.is_admin_profile());
create policy admins_manage_session_attendance on public.session_attendance for all to authenticated using (public.is_admin_profile()) with check (public.is_admin_profile());
create policy trainees_read_own_speech_scores on public.speech_scores for select to authenticated using (trainee_id = auth.uid() or public.is_admin_profile());
create policy admins_manage_speech_scores on public.speech_scores for all to authenticated using (public.is_admin_profile()) with check (public.is_admin_profile());
grant select, insert, update, delete on public.event_attendance, public.session_attendance, public.speech_scores to authenticated, service_role;
create or replace view public.leaderboard_profiles as
  select id, full_name, case when is_deleted then 'removed' else enrollment_status end as enrollment_status
  from public.profiles where role = 'trainee' and is_hidden = false and leaderboard_hidden = false;
grant select on public.leaderboard_profiles to authenticated;

-- Admin-only RPC for atomic, notification-free historical task logging.
create or replace function public.log_historical_task(
  p_trainee_id uuid,
  p_admin_id uuid,
  p_task_id integer,
  p_title text,
  p_description text,
  p_submitted_at timestamptz,
  p_historical_label text,
  p_awarded_points integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task_id integer;
  v_title text;
  v_submission_id integer;
begin
  if p_task_id is null then
    if nullif(trim(p_title), '') is null then raise exception 'Task title is required'; end if;
    insert into public.tasks (title, description, deadline, created_by, approval_status)
    values (trim(p_title), nullif(trim(p_description), ''), p_submitted_at, p_admin_id, 'approved')
    returning id, title into v_task_id, v_title;
  else
    select id, title into v_task_id, v_title from public.tasks
      where id = p_task_id and approval_status = 'approved' for update;
    if v_task_id is null then raise exception 'Approved task not found'; end if;
  end if;

  if exists (select 1 from public.submissions where task_id = v_task_id and trainee_id = p_trainee_id) then
    return jsonb_build_object('skipped', true, 'task_id', v_task_id, 'title', v_title);
  end if;
  if not exists (select 1 from public.task_assignments where task_id = v_task_id and trainee_id = p_trainee_id) then
    insert into public.task_assignments (task_id, trainee_id) values (v_task_id, p_trainee_id);
  end if;

  insert into public.submissions (
    task_id, trainee_id, status, is_late, is_historical, historical_label,
    awarded_points, submitted_at, reviewed_at, reviewed_by
  ) values (
    v_task_id, p_trainee_id, 'approved', false, true, nullif(trim(p_historical_label), ''),
    p_awarded_points, p_submitted_at, p_submitted_at, p_admin_id
  ) returning id into v_submission_id;
  insert into public.points_ledger (
    trainee_id, source_type, task_id, submission_id, points, reason, updated_at
  ) values (
    p_trainee_id, 'task', v_task_id, v_submission_id, p_awarded_points,
    'Historical task logged by Admin', p_submitted_at
  );
  return jsonb_build_object('skipped', false, 'task_id', v_task_id, 'submission_id', v_submission_id, 'title', v_title);
end;
$$;
revoke all on function public.log_historical_task(uuid, uuid, integer, text, text, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.log_historical_task(uuid, uuid, integer, text, text, timestamptz, text, integer) to service_role;
