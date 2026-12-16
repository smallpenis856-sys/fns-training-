-- Make one submission final per trainee/task. File payload remains available to
-- trusted server/admin code, but authenticated trainees have no direct file access.
create or replace function public.prevent_submission_payload_changes()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if auth.role() = 'authenticated' then
      raise exception 'Submitted assignments are locked';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.task_id is distinct from old.task_id
      or new.trainee_id is distinct from old.trainee_id
      or new.note is distinct from old.note
      or new.is_late is distinct from old.is_late
      or new.submitted_at is distinct from old.submitted_at then
      raise exception 'Submitted assignment payload is immutable';
    end if;
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext(new.task_id::text || ':' || new.trainee_id::text));
  if exists (
    select 1 from public.submissions s
    where s.task_id = new.task_id and s.trainee_id = new.trainee_id
  ) then
    raise exception 'This assignment has already been submitted and is locked';
  end if;
  return new;
end;
$$;

drop trigger if exists lock_submission_payload on public.submissions;
create trigger lock_submission_payload
before insert or update or delete on public.submissions
for each row execute function public.prevent_submission_payload_changes();

drop trigger if exists lock_submission_file_payload on public.submission_files;
create or replace function public.prevent_submission_file_changes()
returns trigger language plpgsql as $$
begin
  if auth.role() = 'authenticated' then
    raise exception 'Submitted assignment files are locked';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger lock_submission_file_payload
before update or delete on public.submission_files
for each row execute function public.prevent_submission_file_changes();

-- Column-level grants let a logged-in trainee read only a non-sensitive status
-- projection. The application API uses its server-side service role for review.
revoke select on public.submissions from authenticated;
grant select (id, task_id, status, is_late, grade, submitted_at, reviewed_at)
  on public.submissions to authenticated;
revoke select on public.submission_files from authenticated;

-- Preserve only the trainee's own safe status rows; no direct write policies exist.
drop policy if exists trainees_read_own_submission_files on public.submission_files;
