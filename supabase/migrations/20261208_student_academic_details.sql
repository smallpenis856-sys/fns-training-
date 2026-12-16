alter table public.profiles
  add column if not exists roll_number text,
  add column if not exists batch text,
  add column if not exists department text;

create or replace function public.prevent_trainee_academic_detail_updates()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' and (
    new.roll_number is distinct from old.roll_number
    or new.batch is distinct from old.batch
    or new.department is distinct from old.department
    or new.real_email is distinct from old.real_email
  ) then
    raise exception 'Academic details are managed by the Admin Officer';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_trainee_academic_details on public.profiles;
create trigger protect_trainee_academic_details
before update on public.profiles
for each row execute function public.prevent_trainee_academic_detail_updates();
