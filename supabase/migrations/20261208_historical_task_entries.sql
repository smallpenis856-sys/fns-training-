-- Historical submissions are entered by Admins without file uploads or review email flows.
alter table public.tasks
  add column if not exists approval_status text not null default 'approved';

alter table public.submissions
  add column if not exists is_historical boolean not null default false,
  add column if not exists historical_label text,
  add column if not exists awarded_points integer not null default 0;
