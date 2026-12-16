alter table public.events
  add column if not exists announcement_date date,
  add column if not exists announcement_time time without time zone;

comment on column public.events.announcement_date is 'Optional date displayed for announcement posts.';
comment on column public.events.announcement_time is 'Optional time displayed for announcement posts.';
