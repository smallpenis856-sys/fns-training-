-- Gallery photos for the Admin Panel and Student Portal.
-- Images live in the existing task-files storage bucket under gallery/;
-- rows are only accessed through the service-role API (api/gallery.js).
create table if not exists public.gallery_photos (
  id bigint generated always as identity primary key,
  title text not null default '',
  caption text not null default '',
  category text not null check (category in ('events', 'tasks', 'debates', 'sessions')),
  storage_path text not null,
  file_name text not null default '',
  mime_type text not null default 'image/jpeg',
  size_bytes integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists gallery_photos_category_created_idx
  on public.gallery_photos (category, created_at desc);

alter table public.gallery_photos enable row level security;
drop policy if exists no_direct_access on public.gallery_photos;
create policy no_direct_access on public.gallery_photos for all using (false);
