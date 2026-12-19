-- Lahore targeting and mandatory next-day feedback for newly-created physical events.
-- Existing events remain opted out; do not backfill feedback_enabled.
alter table public.profiles add column if not exists is_lahore boolean not null default false;
alter table public.events add column if not exists feedback_enabled boolean not null default false;

create table if not exists public.event_feedback (
  id uuid primary key default gen_random_uuid(),
  event_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  attended boolean not null default true,
  comment text not null,
  created_at timestamptz not null default now(),
  constraint event_feedback_event_trainee_unique unique (event_id, trainee_id),
  constraint event_feedback_comment_nonempty check (length(btrim(comment)) > 0)
);
create index if not exists event_feedback_event_created_idx on public.event_feedback (event_id, created_at desc);
create index if not exists event_feedback_trainee_idx on public.event_feedback (trainee_id);

alter table public.event_feedback enable row level security;
grant select, insert on public.event_feedback to authenticated, service_role;

drop policy if exists "View feedback for visible physical events" on public.event_feedback;
create policy "View feedback for visible physical events" on public.event_feedback
for select to authenticated using (
  exists (
    select 1 from public.events e
    where e.id = event_id and e.type = 'professional_visit' and e.feedback_enabled = true
      and e.approval_status = 'approved'
  )
);

drop policy if exists "Active Lahore trainees submit own eligible event feedback" on public.event_feedback;
create policy "Active Lahore trainees submit own eligible event feedback" on public.event_feedback
for insert to authenticated with check (
  trainee_id = auth.uid()
  and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'trainee'
      and p.is_deleted = false and p.enrollment_status = 'active' and p.is_lahore = true
  )
  and exists (
    select 1 from public.events e where e.id = event_id and e.type = 'professional_visit'
      and e.feedback_enabled = true and e.approval_status = 'approved'
      and (now() at time zone 'Asia/Karachi')::date >= ((e.starts_at at time zone 'Asia/Karachi')::date + 1)
      and (select (p.created_at at time zone 'Asia/Karachi')::date from public.profiles p where p.id = auth.uid())
          <= (e.starts_at at time zone 'Asia/Karachi')::date
  )
);
