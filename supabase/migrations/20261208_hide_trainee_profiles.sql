-- Keep a trainee account usable while excluding its identity from shared/admin lists.
alter table public.profiles
  add column if not exists is_hidden boolean not null default false;

create or replace view public.leaderboard_profiles as
  select id, full_name, case when is_deleted then 'removed' else enrollment_status end as enrollment_status
  from public.profiles
  where role = 'trainee' and is_hidden = false;

grant select on public.leaderboard_profiles to authenticated;

update public.profiles
set is_hidden = true, updated_at = now()
where role = 'trainee' and full_name ilike '%umar majeed%';
