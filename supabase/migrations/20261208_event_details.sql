alter table public.events
  add column if not exists meeting_link text,
  add column if not exists recording_link text,
  add column if not exists venue text,
  add column if not exists map_link text;
