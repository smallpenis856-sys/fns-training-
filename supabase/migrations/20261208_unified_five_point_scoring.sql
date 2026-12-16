-- Normalize the existing integer-ID event model and establish one five-point scale.
update public.tasks set default_points = least(greatest(coalesce(default_points, 5), 0), 5);
alter table public.tasks alter column default_points set default 5;

update public.submissions
set points_awarded = least(greatest(coalesce(points_awarded, 0), 0), 5),
    awarded_points = least(greatest(coalesce(awarded_points, 0), 0), 5);
update public.task_submissions
set points_awarded = least(greatest(coalesce(points_awarded, 0), 0), 5);
update public.points_ledger set points = least(greatest(coalesce(points, 0), 0), 5) where source_type = 'task';

alter table public.submissions drop constraint if exists submissions_points_awarded_five_check;
alter table public.submissions add constraint submissions_points_awarded_five_check check (points_awarded between 0 and 5);
alter table public.submissions drop constraint if exists submissions_awarded_points_five_check;
alter table public.submissions add constraint submissions_awarded_points_five_check check (awarded_points between 0 and 5);
alter table public.task_submissions drop constraint if exists task_submissions_points_awarded_five_check;
alter table public.task_submissions add constraint task_submissions_points_awarded_five_check check (points_awarded between 0 and 5);
alter table public.tasks drop constraint if exists tasks_default_points_five_check;
alter table public.tasks add constraint tasks_default_points_five_check check (default_points between 0 and 5);

-- The application stores Visits, Sessions, and Speaking Topics in public.events
-- (serial integer IDs), rather than separate UUID-keyed tables. These records
-- remain separate by event type and retain independent RSVP semantics.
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

-- Preserve existing admin-entered attendance while translating the former 1-point
-- attendance award to the new 5-point scale. RSVPs are deliberately not copied.
insert into public.event_attendance (event_id, trainee_id, attended, points_awarded, updated_at)
select a.event_id, a.trainee_id, a.status = 'present', case when a.status = 'present' then 5 else 0 end, coalesce(a.marked_at, now())
from public.attendance a join public.events e on e.id = a.event_id
where e.type = 'professional_visit'
on conflict (event_id, trainee_id) do update set attended = excluded.attended, points_awarded = excluded.points_awarded, updated_at = excluded.updated_at;
insert into public.session_attendance (session_id, trainee_id, attended, points_awarded, updated_at)
select a.event_id, a.trainee_id, a.status = 'present', case when a.status = 'present' then 5 else 0 end, coalesce(a.marked_at, now())
from public.attendance a join public.events e on e.id = a.event_id
where e.type in ('learning_session', 'workshop_other')
on conflict (session_id, trainee_id) do update set attended = excluded.attended, points_awarded = excluded.points_awarded, updated_at = excluded.updated_at;

alter table public.event_attendance enable row level security;
alter table public.session_attendance enable row level security;
alter table public.speech_scores enable row level security;
grant select, insert, update, delete on public.event_attendance, public.session_attendance, public.speech_scores to authenticated, service_role;
drop policy if exists trainees_read_own_event_attendance on public.event_attendance;
create policy trainees_read_own_event_attendance on public.event_attendance for select to authenticated using (trainee_id = auth.uid() or public.is_admin_profile());
drop policy if exists admins_manage_event_attendance on public.event_attendance;
create policy admins_manage_event_attendance on public.event_attendance for all to authenticated using (public.is_admin_profile()) with check (public.is_admin_profile());
drop policy if exists trainees_read_own_session_attendance on public.session_attendance;
create policy trainees_read_own_session_attendance on public.session_attendance for select to authenticated using (trainee_id = auth.uid() or public.is_admin_profile());
drop policy if exists admins_manage_session_attendance on public.session_attendance;
create policy admins_manage_session_attendance on public.session_attendance for all to authenticated using (public.is_admin_profile()) with check (public.is_admin_profile());
drop policy if exists trainees_read_own_speech_scores on public.speech_scores;
create policy trainees_read_own_speech_scores on public.speech_scores for select to authenticated using (trainee_id = auth.uid() or public.is_admin_profile());
drop policy if exists admins_manage_speech_scores on public.speech_scores;
create policy admins_manage_speech_scores on public.speech_scores for all to authenticated using (public.is_admin_profile()) with check (public.is_admin_profile());

-- Backfill point-ledger rows for independent category history.
delete from public.points_ledger where source_type = 'attendance';
insert into public.points_ledger (trainee_id, source_type, event_id, points, reason, updated_at)
select trainee_id, 'event', event_id, points_awarded, 'Event attendance (5-point scale)', updated_at from public.event_attendance
on conflict do nothing;
insert into public.points_ledger (trainee_id, source_type, event_id, points, reason, updated_at)
select trainee_id, 'session', session_id, points_awarded, 'Session attendance (5-point scale)', updated_at from public.session_attendance
on conflict do nothing;
