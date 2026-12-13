alter table public.events add column if not exists image_url text;
alter table public.events add column if not exists location text;
alter table public.events add column if not exists recipient_ids uuid[];

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'events_professional_visit_image_required') then
    alter table public.events add constraint events_professional_visit_image_required
      check (type <> 'professional_visit' or nullif(trim(image_url), '') is not null) not valid;
  end if;
end $$;
