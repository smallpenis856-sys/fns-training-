alter table public.tasks
  add column if not exists send_email_on_publish boolean not null default false,
  add column if not exists email_sent_at timestamptz;
alter table public.events
  add column if not exists send_email_on_publish boolean not null default false,
  add column if not exists email_sent_at timestamptz;
