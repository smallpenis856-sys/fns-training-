-- Global master switch for the two-officer content approval workflow.
create table if not exists public.portal_settings (
  key text primary key,
  value boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.portal_settings (key, value)
values ('require_admin_officer_approval', true)
on conflict (key) do nothing;

alter table public.portal_settings enable row level security;
drop policy if exists no_direct_access on public.portal_settings;
create policy no_direct_access on public.portal_settings for all using (false);
drop policy if exists authenticated_read_approval_setting on public.portal_settings;
create policy authenticated_read_approval_setting on public.portal_settings
  for select to authenticated
  using (key = 'require_admin_officer_approval');
drop policy if exists admins_update_approval_setting on public.portal_settings;
create policy admins_update_approval_setting on public.portal_settings
  for update to authenticated
  using (
    key = 'require_admin_officer_approval'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.is_deleted)
  )
  with check (
    key = 'require_admin_officer_approval'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.is_deleted)
  );
grant select, update on public.portal_settings to authenticated;
