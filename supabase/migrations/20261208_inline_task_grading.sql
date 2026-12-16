alter table public.tasks
  add column if not exists default_points integer not null default 0;

alter table public.submissions
  add column if not exists points_awarded integer not null default 0,
  add column if not exists points_is_custom boolean not null default false;
alter table public.submissions alter column is_late set default false;
alter table public.submissions alter column is_late set not null;
alter table public.submissions alter column status set default 'submitted';
alter table public.submissions alter column status set not null;
alter table public.submissions drop constraint if exists submissions_status_check;
alter table public.submissions add constraint submissions_status_check
  check (status in ('pending', 'submitted', 'approved', 'rejected'));

-- A synchronized table provides the requested task_submissions contract while
-- keeping the established submissions table and its existing foreign keys.
create table if not exists public.task_submissions (
  id integer primary key references public.submissions(id) on delete cascade,
  task_id integer not null references public.tasks(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'submitted' check (status in ('pending','submitted','approved','rejected')),
  is_late boolean not null default false,
  grade text,
  points_awarded integer not null default 0,
  points_is_custom boolean not null default false,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  is_historical boolean not null default false,
  submitted_at timestamptz not null default now(),
  note text,
  feedback text
);

create or replace function public.sync_task_submission_compat()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.task_submissions where id = old.id;
    return old;
  end if;
  insert into public.task_submissions (
    id,task_id,trainee_id,status,is_late,grade,points_awarded,points_is_custom,
    reviewed_by,reviewed_at,is_historical,submitted_at,note,feedback
  ) values (
    new.id,new.task_id,new.trainee_id,new.status,coalesce(new.is_late,false),new.grade,
    case when new.is_historical then coalesce(new.awarded_points,0) else coalesce(new.points_awarded,0) end,
    coalesce(new.points_is_custom,false),new.reviewed_by,new.reviewed_at,coalesce(new.is_historical,false),
    coalesce(new.submitted_at,now()),new.note,new.feedback
  ) on conflict (id) do update set
    task_id=excluded.task_id,trainee_id=excluded.trainee_id,status=excluded.status,
    is_late=excluded.is_late,grade=excluded.grade,points_awarded=excluded.points_awarded,
    points_is_custom=excluded.points_is_custom,reviewed_by=excluded.reviewed_by,
    reviewed_at=excluded.reviewed_at,is_historical=excluded.is_historical,
    submitted_at=excluded.submitted_at,note=excluded.note,feedback=excluded.feedback;
  return new;
end;
$$;
drop trigger if exists submissions_sync_task_submissions on public.submissions;
create trigger submissions_sync_task_submissions
after insert or update or delete on public.submissions
for each row execute function public.sync_task_submission_compat();
insert into public.task_submissions (
  id,task_id,trainee_id,status,is_late,grade,points_awarded,points_is_custom,
  reviewed_by,reviewed_at,is_historical,submitted_at,note,feedback
)
select id,task_id,trainee_id,status,coalesce(is_late,false),grade,
       case when is_historical then coalesce(awarded_points,0) else coalesce(points_awarded,0) end,
       coalesce(points_is_custom,false),reviewed_by,reviewed_at,coalesce(is_historical,false),
       coalesce(submitted_at,now()),note,feedback
from public.submissions
on conflict (id) do update set status=excluded.status,is_late=excluded.is_late,
  grade=excluded.grade,points_awarded=excluded.points_awarded,reviewed_by=excluded.reviewed_by,
  reviewed_at=excluded.reviewed_at,is_historical=excluded.is_historical;
revoke all on public.task_submissions from public, anon, authenticated;
grant select, insert, update, delete on public.task_submissions to service_role;
