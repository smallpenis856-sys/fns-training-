create table if not exists public.notification_reads (
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  notification_id text not null,
  read_at timestamptz not null default now(),
  primary key (trainee_id, notification_id)
);

alter table public.notification_reads enable row level security;
