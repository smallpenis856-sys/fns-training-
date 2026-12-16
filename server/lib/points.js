// Points engine.
//  - Per task, only the BEST approved submission counts.
//  - Grade A = 3, B = 2, C = 1.
//  - Early bonus (approved only): +1 when submitted before the deadline,
//    +2 when submitted at least 2 days before the deadline.
//  - Late submissions receive the full grade points with no deduction.
//  - Attendance: +1 for each Present at a Learning Session, Public Speaking Talk
//    or Professional Visit.
import supabase from '../../api/db-client.js';

export const GRADE_POINTS = { A: 3, B: 2, C: 1 };
const DAY_MS = 24 * 60 * 60 * 1000;

export function pointsForSubmission(submission, deadlineIso) {
  const base = GRADE_POINTS[submission.grade] || 0;
  const submitted = new Date(submission.submitted_at).getTime();
  const deadline = new Date(deadlineIso).getTime();
  if (submitted > deadline) {
    return { points: base, reason: `Grade ${submission.grade} (${base})` };
  }
  const early = deadline - submitted;
  const bonus = early >= 2 * DAY_MS ? 2 : 1;
  return {
    points: base + bonus,
    reason: `Grade ${submission.grade} (${base}) + ${bonus} early bonus`,
  };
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
  if (!submissions?.length) return;

  const now = new Date().toISOString();
  const entries = submissions.map((submission) => {
    const calculated = submission.is_historical
      ? { points: submission.awarded_points ?? submission.points_awarded ?? 0, reason: 'Historical task points' }
      : submission.points_is_custom
      ? { points: submission.points_awarded ?? 0, reason: 'Admin-assigned task points' }
      : pointsForSubmission(submission, task.deadline);
    return {
      trainee_id: traineeId,
      source_type: 'task',
      task_id: taskId,
      submission_id: submission.id,
      points: calculated.points,
      reason: calculated.reason,
      updated_at: now,
    };
  });
  await supabase.from('points_ledger').insert(entries);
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
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id,full_name,enrollment_status,is_deleted,leaderboard_hidden')
    .eq('role', 'trainee')
    .eq('is_hidden', false)
    .eq('leaderboard_hidden', false);
  const { data: ledger } = await supabase.from('points_ledger').select('trainee_id,points');
  const totals = new Map();
  (profiles || []).forEach((p) => totals.set(p.id, 0));
  (ledger || []).forEach((row) => {
    if (totals.has(row.trainee_id)) {
      totals.set(row.trainee_id, totals.get(row.trainee_id) + (row.points || 0));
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
