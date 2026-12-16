-- RSVP responses are separate from final gate-check attendance, so changing an RSVP never changes points.
create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('going', 'not_going')),
  updated_at timestamptz not null default now(),
  constraint event_rsvps_event_trainee_unique unique (event_id, trainee_id)
);

create index if not exists event_rsvps_event_id_idx on public.event_rsvps(event_id);
alter table public.event_rsvps enable row level security;
grant select, insert, update on public.event_rsvps to authenticated;

drop policy if exists "Trainees read own event RSVPs" on public.event_rsvps;
create policy "Trainees read own event RSVPs" on public.event_rsvps
  for select to authenticated using (trainee_id = auth.uid());
drop policy if exists "Admins read all event RSVPs" on public.event_rsvps;
create policy "Admins read all event RSVPs" on public.event_rsvps
  for select to authenticated using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
drop policy if exists "Trainees create own event RSVPs" on public.event_rsvps;
create policy "Trainees create own event RSVPs" on public.event_rsvps
  for insert to authenticated with check (
    trainee_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'trainee' and p.is_deleted = false and p.enrollment_status = 'active')
    and exists (select 1 from public.events e where e.id = event_id and e.type = 'professional_visit')
  );
drop policy if exists "Trainees update own event RSVPs" on public.event_rsvps;
create policy "Trainees update own event RSVPs" on public.event_rsvps
  for update to authenticated using (trainee_id = auth.uid()) with check (
    trainee_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'trainee' and p.is_deleted = false and p.enrollment_status = 'active')
    and exists (select 1 from public.events e where e.id = event_id and e.type = 'professional_visit')
  );

-- Announcements are stored as event rows of type 'announcement' in this application.
alter table public.events add column if not exists is_pinned boolean not null default false;
comment on column public.events.is_pinned is 'Pin announcement posts above other announcements.';
