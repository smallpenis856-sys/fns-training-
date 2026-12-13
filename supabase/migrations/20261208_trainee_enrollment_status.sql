alter table public.profiles
  add column if not exists enrollment_status text not null default 'active';

alter table public.profiles
  drop constraint if exists profiles_enrollment_status_check;
alter table public.profiles
  add constraint profiles_enrollment_status_check
  check (enrollment_status in ('active', 'left', 'removed'));

update public.profiles
set enrollment_status = 'removed'
where is_deleted = true and enrollment_status <> 'removed';

create or replace function public.is_admin_profile()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

drop policy if exists admins_update_profiles on public.profiles;
create policy admins_update_profiles on public.profiles
  for update to authenticated
  using (public.is_admin_profile())
  with check (public.is_admin_profile());

create or replace view public.leaderboard_profiles as
  select id, full_name,
    case when is_deleted then 'removed' else enrollment_status end as enrollment_status
  from public.profiles
  where role = 'trainee';

grant select on public.leaderboard_profiles to authenticated;
