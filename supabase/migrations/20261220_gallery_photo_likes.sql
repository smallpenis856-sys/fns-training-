-- Likes on gallery photos (Student Portal opened gallery view).
-- One row per student per photo; rows are only accessed through the
-- service-role API (api/gallery.js), same pattern as gallery_photos.
create table if not exists public.gallery_photo_likes (
  photo_id bigint not null references public.gallery_photos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (photo_id, user_id)
);

create index if not exists gallery_photo_likes_photo_idx
  on public.gallery_photo_likes (photo_id);

alter table public.gallery_photo_likes enable row level security;
drop policy if exists no_direct_access on public.gallery_photo_likes;
create policy no_direct_access on public.gallery_photo_likes for all using (false);
