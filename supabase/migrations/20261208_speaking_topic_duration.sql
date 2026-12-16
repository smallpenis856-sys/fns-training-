alter table public.events
  add column if not exists duration text not null default '3–5 minutes',
  add column if not exists meeting_link text;

update public.events
set meeting_link = location
where type = 'public_speaking_talk'
  and meeting_link is null
  and location ~* '^https?://';
