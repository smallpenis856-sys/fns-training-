create table if not exists public.event_absence_notices (
  id serial primary key,
  event_id integer not null references public.events(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 180),
  submitted_at timestamptz not null default now(),
  unique (event_id, trainee_id)
);

alter table public.event_absence_notices enable row level security;
