alter table public.profiles add column if not exists officer_slot smallint;
create unique index if not exists profiles_unique_officer_slot on public.profiles(officer_slot) where officer_slot in (1,2);

alter table public.tasks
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
  add column if not exists rejected_by_name text;
alter table public.events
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
  add column if not exists rejected_by_name text;

alter table public.tasks drop constraint if exists tasks_approval_status_check;
alter table public.tasks add constraint tasks_approval_status_check check (approval_status in ('pending_approval','approved','rejected'));
alter table public.tasks alter column approval_status set default 'pending_approval';
alter table public.events drop constraint if exists events_approval_status_check;
alter table public.events add constraint events_approval_status_check check (approval_status in ('pending_approval','approved','rejected'));
alter table public.events alter column approval_status set default 'pending_approval';

create or replace function public.is_approval_officer()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin' and p.officer_slot in (1,2)); $$;

-- Trainees can only read approved tasks/events; assigned-task and audience filters are also enforced in the API.
drop policy if exists trainees_read_assigned_tasks on public.tasks;
create policy trainees_read_assigned_tasks on public.tasks for select to authenticated using (
  approval_status='approved' and exists(select 1 from public.task_assignments ta where ta.task_id=tasks.id and ta.trainee_id=auth.uid())
);
drop policy if exists trainees_read_assigned_task_files on public.task_files;
create policy trainees_read_assigned_task_files on public.task_files for select to authenticated using (
  exists(select 1 from public.tasks t join public.task_assignments ta on ta.task_id=t.id where t.id=task_files.task_id and t.approval_status='approved' and ta.trainee_id=auth.uid())
);
drop policy if exists trainees_read_events on public.events;
create policy trainees_read_events on public.events for select to authenticated using (approval_status='approved' and (recipient_ids is null or auth.uid() = any(recipient_ids)));
drop policy if exists approval_officers_read_tasks on public.tasks;
create policy approval_officers_read_tasks on public.tasks for select to authenticated using (public.is_approval_officer());
drop policy if exists approval_officers_read_events on public.events;
create policy approval_officers_read_events on public.events for select to authenticated using (public.is_approval_officer());
