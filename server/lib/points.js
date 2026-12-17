// Unified five-point scoring helpers. Late status is informational only.
import supabase from '../../api/db-client.js';
import { calculateTaskSessionPoints, clampTaskPoints, decodeWeeklyLedger } from './weeklyPoints.js';

export const MAX_ITEM_POINTS = 5;
export const MAX_TASK_POINTS = 5;
export function clampPoints(value, fallback = 0) {
  const points = Number(value);
  return Number.isInteger(points) ? Math.max(0, Math.min(MAX_ITEM_POINTS, points)) : fallback;
}

export function pointsForSubmission(submission, task) {
  const savedPoints = submission.points_awarded ?? submission.awarded_points;
  const points = savedPoints !== null && savedPoints !== undefined
    ? clampPoints(savedPoints)
    : clampPoints(task?.default_points ?? MAX_TASK_POINTS);
  return { points, reason: `Task points (${points}/${MAX_TASK_POINTS})` };
}

export async function recomputeTaskPoints(taskId, traineeId) {
  if (!taskId || !traineeId) return;
  const { data: task } = await supabase
    .from('tasks')
    .select('id,deadline,default_points')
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
      ? { points: clampPoints(submission.awarded_points ?? submission.points_awarded), reason: 'Historical task points' }
      : submission.points_is_custom
      ? { points: clampPoints(submission.points_awarded ?? submission.awarded_points), reason: 'Admin-assigned task points' }
      : pointsForSubmission(submission, task);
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
  const { data: event } = await supabase.from('events').select('id,type,title').eq('id', eventId).maybeSingle();
  if (!event) return;
  const speech = event.type === 'public_speaking_talk';
  const session = ['learning_session', 'workshop_other'].includes(event.type);
  const table = speech ? 'speech_scores' : session ? 'session_attendance' : 'event_attendance';
  const key = speech ? 'speech_id' : session ? 'session_id' : 'event_id';
  const sourceType = speech ? 'speaking_topic' : session ? 'session' : 'event';
  await supabase.from('points_ledger').delete().eq('trainee_id', traineeId).eq('source_type', sourceType).eq('event_id', eventId);
  const { data: score } = await supabase.from(table).select('points_awarded').eq(key, eventId).eq('trainee_id', traineeId).maybeSingle();
  const points = clampPoints(score?.points_awarded);
  if (!points) return;
  await supabase.from('points_ledger').insert({ trainee_id: traineeId, source_type: sourceType, event_id: eventId, points, reason: `${event.title} (${points}/5)`, updated_at: new Date().toISOString() });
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
  const [{ data: eventScores }, { data: sessionScores }, { data: speechScores }] = await Promise.all([
    supabase.from('event_attendance').select('event_id').eq('trainee_id', traineeId),
    supabase.from('session_attendance').select('session_id').eq('trainee_id', traineeId),
    supabase.from('speech_scores').select('speech_id').eq('trainee_id', traineeId),
  ]);
  const eventIds = [...new Set([...(eventScores || []).map((row) => row.event_id), ...(sessionScores || []).map((row) => row.session_id), ...(speechScores || []).map((row) => row.speech_id)])];
  for (const eventId of eventIds) await recomputeEventPoints(eventId, traineeId);
}

/** Leaderboard: rank, name, points only. Deleted trainees never appear. */
export async function getLeaderboard() {
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id,full_name,enrollment_status,is_deleted,leaderboard_hidden')
    .eq('role', 'trainee')
    .eq('is_hidden', false)
    .eq('leaderboard_hidden', false);
  const [{ data: taskScores }, { data: eventScores }, { data: sessionScores }, { data: speechScores }, { data: tasks }, { data: events }, { data: weeklyScores }] = await Promise.all([
    supabase.from('submissions').select('trainee_id,task_id,status,points_awarded,awarded_points').in('status', ['approved', 'graded']),
    supabase.from('event_attendance').select('trainee_id,points_awarded'),
    supabase.from('session_attendance').select('trainee_id,session_id,points_awarded'),
    supabase.from('speech_scores').select('trainee_id,points_awarded'),
    supabase.from('tasks').select('id,deadline'),
    supabase.from('events').select('id,starts_at,type').in('type', ['learning_session', 'workshop_other']),
    supabase.from('points_ledger').select('trainee_id,points,reason').like('reason', 'weekly_%_points:%'),
  ]);
  const totals = new Map();
  const weeklyOverrides = decodeWeeklyLedger(weeklyScores || []);
  (profiles || []).forEach((profile) => {
    const base = calculateTaskSessionPoints({ traineeId: profile.id, submissions: taskScores || [], tasks: tasks || [], sessionScores: sessionScores || [], events: events || [], weeklyScores: weeklyOverrides });
    const eventPoints = (eventScores || []).filter((row) => row.trainee_id === profile.id).reduce((sum, row) => sum + clampPoints(row.points_awarded), 0);
    const speechPoints = (speechScores || []).filter((row) => row.trainee_id === profile.id).reduce((sum, row) => sum + clampPoints(row.points_awarded), 0);
    totals.set(profile.id, base.task_points + base.session_points + eventPoints + speechPoints);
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
