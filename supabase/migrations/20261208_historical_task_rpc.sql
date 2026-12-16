-- Atomic historical-task logging: no mail delivery or approval workflow is invoked.
create or replace function public.log_historical_task(
  p_trainee_id uuid,
  p_admin_id uuid,
  p_task_id integer,
  p_title text,
  p_description text,
  p_submitted_at timestamptz,
  p_historical_label text,
  p_awarded_points integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task_id integer;
  v_title text;
  v_submission_id integer;
begin
  if p_task_id is null then
    if nullif(trim(p_title), '') is null then
      raise exception 'Task title is required';
    end if;
    insert into public.tasks (title, description, deadline, created_by, approval_status)
    values (trim(p_title), nullif(trim(p_description), ''), p_submitted_at, p_admin_id, 'approved')
    returning id, title into v_task_id, v_title;
  else
    select id, title into v_task_id, v_title
      from public.tasks
      where id = p_task_id and approval_status = 'approved'
      for update;
    if v_task_id is null then
      raise exception 'Approved task not found';
    end if;
  end if;

  if exists (
    select 1 from public.submissions
    where task_id = v_task_id and trainee_id = p_trainee_id
  ) then
    return jsonb_build_object('skipped', true, 'task_id', v_task_id, 'title', v_title);
  end if;

  if not exists (
    select 1 from public.task_assignments
    where task_id = v_task_id and trainee_id = p_trainee_id
  ) then
    insert into public.task_assignments (task_id, trainee_id)
    values (v_task_id, p_trainee_id);
  end if;

  insert into public.submissions (
    task_id, trainee_id, status, is_late, is_historical, historical_label,
    awarded_points, submitted_at, reviewed_at, reviewed_by
  ) values (
    v_task_id, p_trainee_id, 'approved', false, true, nullif(trim(p_historical_label), ''),
    p_awarded_points, p_submitted_at, p_submitted_at, p_admin_id
  ) returning id into v_submission_id;

  insert into public.points_ledger (
    trainee_id, source_type, task_id, submission_id, points, reason, updated_at
  ) values (
    p_trainee_id, 'task', v_task_id, v_submission_id, p_awarded_points,
    'Historical task logged by Admin', p_submitted_at
  );

  return jsonb_build_object('skipped', false, 'task_id', v_task_id, 'submission_id', v_submission_id, 'title', v_title);
end;
$$;

revoke all on function public.log_historical_task(uuid, uuid, integer, text, text, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.log_historical_task(uuid, uuid, integer, text, text, timestamptz, text, integer) to service_role;
