// Points engine.
//  - Per task, only the BEST approved submission counts.
//  - Points are numeric and assigned by the Admin Officer at review time
//    (stored on the submission as points_awarded / awarded_points).
//  - Attendance: +1 for each Present at a Learning Session, Debate Session
//    or Professional Visit.
import supabase from '../../api/db-client.js';

function submissionPoints(submission) {
  return submission.is_historical
    ? submission.awarded_points ?? submission.points_awarded ?? 0
    : submission.points_is_custom
    ? submission.points_awarded ?? 0
    : submission.awarded_points ?? submission.points_awarded ?? 0;
}

function weekForDeadline(deadlineIso, anchorMs) {
  const diffDays = (new Date(deadlineIso).getTime() - anchorMs) / 86400000;
  return Math.min(6, Math.max(1, Math.floor(diffDays / 7) + 1));
}

// Mark-sheet connection: a week's task marks are the total of the trainee's
// approved submission points on that week's tasks (the program runs one task
// per week, weeks counted from the earliest task deadline), capped at the
// weekly task component maximum of 10. Session/debate marks entered manually
// on the mark sheet are preserved.
export async function syncWeeklyTaskMarks(traineeId, task) {
  if (!traineeId || !task?.deadline) return;
  const { data: tasks } = await supabase.from('tasks').select('id,deadline');
  if (!tasks?.length) return;
  const anchorMs = Math.min(...tasks.map((t) => new Date(t.deadline).getTime()));
  const week = weekForDeadline(task.deadline, anchorMs);
  const weekTaskIds = tasks.filter((t) => weekForDeadline(t.deadline, anchorMs) === week).map((t) => t.id);
  let total = 0;
  if (weekTaskIds.length) {
    const { data: subs } = await supabase
      .from('submissions')
      .select('*')
      .eq('trainee_id', traineeId)
      .eq('status', 'approved')
      .in('task_id', weekTaskIds);
    total = (subs || []).reduce((sum, s) => sum + (submissionPoints(s) || 0), 0);
  }
  total = Math.max(0, Math.min(10, total));
  const { data: existing } = await supabase
    .from('weekly_marks')
    .select('session_marks,debate_marks')
    .eq('trainee_id', traineeId)
    .eq('week', week)
    .maybeSingle();
  await supabase.from('weekly_marks').upsert(
    {
      trainee_id: traineeId,
      week,
      task_marks: total,
      session_marks: existing?.session_marks ?? 0,
      debate_marks: week === 6 ? existing?.debate_marks ?? null : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'trainee_id,week' }
  );
}

export async function recomputeTaskPoints(taskId, traineeId) {
  if (!taskId || !traineeId) return;
  const { data: task } = await supabase
    .from('tasks')
    .select('id,deadline')
    .eq('id', taskId)
    .maybeSingle();
  if (!task) return;
  const { data: submissions } = await supabase
    .from('submissions')
    .select('*')
    .eq('task_id', taskId)
    .eq('trainee_id', traineeId)
    .eq('status', 'approved');
  await supabase
    .from('points_ledger')
    .delete()
    .eq('trainee_id', traineeId)
    .eq('source_type', 'task')
    .eq('task_id', taskId);
  if (submissions?.length) {
    const now = new Date().toISOString();
    const entries = submissions.map((submission) => ({
      trainee_id: traineeId,
      source_type: 'task',
      task_id: taskId,
      submission_id: submission.id,
      points: submissionPoints(submission),
      reason: submission.is_historical
        ? 'Historical task points'
        : submission.points_is_custom
        ? 'Admin-assigned task points'
        : 'Task points',
      updated_at: now,
    }));
    await supabase.from('points_ledger').insert(entries);
  }

  // Keep the mark sheet (weekly_marks) in sync with the review outcome —
  // also runs when nothing is approved anymore (reject / delete).
  await syncWeeklyTaskMarks(traineeId, task);
}

export async function recomputeEventPoints(eventId, traineeId) {
  if (!eventId || !traineeId) return;
  await supabase
    .from('points_ledger')
    .delete()
    .eq('trainee_id', traineeId)
    .eq('source_type', 'attendance')
    .eq('event_id', eventId);
  const { data: event } = await supabase
    .from('events')
    .select('id,type,title')
    .eq('id', eventId)
    .maybeSingle();
  if (!event || event.type === 'announcement') return;
  const { data: att } = await supabase
    .from('attendance')
    .select('status')
    .eq('event_id', eventId)
    .eq('trainee_id', traineeId)
    .maybeSingle();
  if (!att || att.status !== 'present') return;
  await supabase.from('points_ledger').insert({
    trainee_id: traineeId,
    source_type: 'attendance',
    event_id: eventId,
    points: 1,
    reason: `Present at ${event.title}`,
    updated_at: new Date().toISOString(),
  });
}

export async function recomputeTrainee(traineeId) {
  const { data: subs } = await supabase
    .from('submissions')
    .select('task_id')
    .eq('trainee_id', traineeId)
    .eq('status', 'approved');
  const taskIds = [...new Set((subs || []).map((s) => s.task_id))];
  for (const taskId of taskIds) {
    await recomputeTaskPoints(taskId, traineeId);
  }
  const { data: att } = await supabase
    .from('attendance')
    .select('event_id')
    .eq('trainee_id', traineeId);
  const eventIds = [...new Set((att || []).map((a) => a.event_id))];
  for (const eventId of eventIds) {
    await recomputeEventPoints(eventId, traineeId);
  }
}

/** Leaderboard: rank, name, points only. Deleted trainees never appear. */
export async function getLeaderboard() {
  const [{ data: profiles }, { data: marks }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id,full_name,enrollment_status,is_deleted,leaderboard_hidden')
      .eq('role', 'trainee')
      .eq('is_hidden', false)
      .eq('leaderboard_hidden', false),
    supabase.from('weekly_marks').select('trainee_id,task_marks,session_marks,debate_marks'),
  ]);
  const totals = new Map();
  (profiles || []).forEach((p) => totals.set(p.id, 0));
  (marks || []).forEach((row) => {
    if (totals.has(row.trainee_id)) {
      totals.set(row.trainee_id, totals.get(row.trainee_id) + (row.task_marks || 0) + (row.session_marks || 0) + (row.debate_marks || 0));
    }
  });
  const rows = (profiles || []).map((p) => ({
    trainee_id: p.id,
    full_name: p.full_name,
    enrollment_status: p.is_deleted ? 'removed' : p.enrollment_status || 'active',
    points: totals.get(p.id) || 0,
  }));
  rows.sort((a, b) => b.points - a.points || a.full_name.localeCompare(b.full_name));
  let rank = 0;
  let lastPoints = null;
  rows.forEach((row, index) => {
    if (row.points !== lastPoints) {
      rank = index + 1;
      lastPoints = row.points;
    }
    row.rank = rank;
  });
  return rows;
}
