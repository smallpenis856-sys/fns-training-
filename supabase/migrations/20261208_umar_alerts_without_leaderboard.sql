-- Keep Umar Majeed eligible for normal trainee task/event alerts while excluding
-- his profile from leaderboard rows only.
alter table public.profiles
  add column if not exists leaderboard_hidden boolean not null default false;

update public.profiles
set is_hidden = false,
    leaderboard_hidden = true,
    updated_at = now()
where role = 'trainee'
  and full_name ilike 'umar majeed'
  and is_deleted = false;

create or replace view public.leaderboard_profiles as
  select id, full_name, case when is_deleted then 'removed' else enrollment_status end as enrollment_status
  from public.profiles
  where role = 'trainee' and is_hidden = false and leaderboard_hidden = false;
grant select on public.leaderboard_profiles to authenticated;
