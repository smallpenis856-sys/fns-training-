// One aggregated payload per role so the dashboards load with a single request.
import supabase from './db-client.js';
import { applyCors, handleOptions, pktDateString } from '../server/lib/util.js';
import { getActor } from '../server/lib/auth.js';
import { getSettings, publicSettings } from '../server/lib/settings.js';
import { getLeaderboard } from '../server/lib/points.js';

function isSamePktDay(iso, iso2) {
  return pktDateString(new Date(iso)) === pktDateString(new Date(iso2));
}

async function traineeView(actor, settings) {
  const { data: assignments } = await supabase
    .from('task_assignments')
    .select('task_id')
    .eq('trainee_id', actor.id);
  const taskIds = (assignments || []).map((a) => a.task_id);

  const [{ data: tasks }, { data: submissions }, { data: events }, { data: attendance }, leaderboard] =
    await Promise.all([
      taskIds.length
        ? supabase.from('tasks').select('*').in('id', taskIds).order('deadline')
        : Promise.resolve({ data: [] }),
      supabase
        .from('submissions')
        .select('id,task_id,note,is_late,status,grade,feedback,submitted_at,reviewed_at')
        .eq('trainee_id', actor.id)
        .order('submitted_at', { ascending: false }),
      supabase.from('events').select('*').order('starts_at'),
      supabase.from('attendance').select('event_id,status').eq('trainee_id', actor.id),
      getLeaderboard(),
    ]);
  const eventIds = (events || []).map((event) => event.id);
  const { data: absenceNotices } = eventIds.length
    ? await supabase
        .from('event_absence_notices')
        .select('event_id,reason,submitted_at')
        .eq('trainee_id', actor.id)
        .in('event_id', eventIds)
    : { data: [] };

  const { data: files } = taskIds.length
    ? await supabase.from('task_files').select('*').in('task_id', taskIds).order('id')
    : { data: [] };
  const subIds = (submissions || []).map((s) => s.id);
  const { data: subFiles } = subIds.length
    ? await supabase
        .from('submission_files')
        .select('id,submission_id,file_name,uploaded_at,size_bytes')
        .in('submission_id', subIds)
    : { data: [] };

  const { data: ledger } = await supabase
    .from('points_ledger')
    .select('*')
    .eq('trainee_id', actor.id);

  const mySubs = submissions || [];
  const enrichedTasks = (tasks || []).map((t) => ({
    ...t,
    files: (files || []).filter((f) => f.task_id === t.id),
    submissions: mySubs
      .filter((s) => s.task_id === t.id)
      .map((s) => ({
        ...s,
        files: (subFiles || []).filter((f) => f.submission_id === s.id),
      })),
  }));

  const approved = mySubs.filter((s) => s.status === 'approved');
  const gradeCounts = { A: 0, B: 0, C: 0 };
  approved.forEach((s) => {
    if (gradeCounts[s.grade] !== undefined) gradeCounts[s.grade] += 1;
  });
  const approvedTaskIds = new Set(approved.map((s) => s.task_id));

  const progress = {
    approved_tasks: approvedTaskIds.size,
    late_count: mySubs.filter((s) => s.is_late).length,
    grade_counts: gradeCounts,
    total_points: (ledger || []).reduce((sum, r) => sum + (r.points || 0), 0),
    task_points: (ledger || [])
      .filter((r) => r.source_type === 'task')
      .reduce((sum, r) => sum + (r.points || 0), 0),
    attendance_points: (ledger || [])
      .filter((r) => r.source_type === 'attendance')
      .reduce((sum, r) => sum + (r.points || 0), 0),
    points_detail: ledger || [],
  };

  return {
    role: 'trainee',
    profile: { id: actor.id, full_name: actor.full_name, username: actor.username },
    settings: publicSettings(settings),
    serverNow: new Date().toISOString(),
    tasks: enrichedTasks,
    events: (events || []).map((e) => {
      const notice = (absenceNotices || []).find((item) => item.event_id === e.id);
      return {
        ...e,
        my_attendance: (attendance || []).find((a) => a.event_id === e.id)?.status || null,
        my_absence_notice: notice ? { reason: notice.reason, submitted_at: notice.submitted_at } : null,
      };
    }),
    progress,
    leaderboard: leaderboard.map((row) => ({
      rank: row.rank,
      full_name: row.full_name,
      points: row.points,
      is_me: row.trainee_id === actor.id,
    })),
  };
}

async function adminView(settings) {
  const now = new Date();
  const [
    { data: trainees },
    { data: tasks },
    { data: submissions },
    { data: events },
    { data: activity },
    { data: profiles },
  ] = await Promise.all([
    supabase.from('profiles').select('id').eq('role', 'trainee').eq('is_deleted', false),
    supabase.from('tasks').select('*').order('deadline'),
    supabase.from('submissions').select('id,task_id,trainee_id,status,is_late,submitted_at'),
    supabase.from('events').select('*').order('starts_at'),
    supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(8),
    supabase.from('profiles').select('id,full_name,username').eq('is_deleted', false),
  ]);

  const { data: successfulLogins } = await supabase.from('login_attempts').select('username,created_at').eq('succeeded', true).order('created_at', { ascending: false });
  const pending = (submissions || []).filter((s) => s.status === 'submitted');
  const overdueTasks = (tasks || []).filter((t) => new Date(t.deadline) < now);
  const submittedKeys = new Set((submissions || []).map((s) => `${s.task_id}:${s.trainee_id}`));
  const { data: assignments } = await supabase.from('task_assignments').select('task_id,trainee_id');
  let overdueCount = 0;
  (assignments || []).forEach((a) => {
    const task = (tasks || []).find((t) => t.id === a.task_id);
    if (!task) return;
    if (new Date(task.deadline) < now && !submittedKeys.has(`${a.task_id}:${a.trainee_id}`)) {
      overdueCount += 1;
    }
  });

  const missed = [];
  for (const profile of profiles || []) {
    if (!profile.username) continue;
    const assigned = (assignments || []).filter((a) => a.trainee_id === profile.id).map((a) => (tasks || []).find((t) => t.id === a.task_id)).filter((t) => t && new Date(t.deadline) < now).sort((a, b) => new Date(b.deadline) - new Date(a.deadline));
    const absentConsecutive = assigned.slice(0, 2).length === 2 && assigned.slice(0, 2).every((t) => !(submissions || []).some((s) => s.task_id === t.id && s.trainee_id === profile.id));
    const lastLogin = (successfulLogins || []).find((row) => row.username === profile.username)?.created_at;
    if (absentConsecutive || !lastLogin || now.getTime() - new Date(lastLogin).getTime() >= 7 * 86400000) missed.push({ name: profile.full_name || profile.username, username: profile.username, reason: absentConsecutive ? 'Missed two consecutive tasks' : !lastLogin ? 'No recorded successful login' : 'No login for 7+ days' });
  }
  const nameOf = (id) => (profiles || []).find((p) => p.id === id)?.full_name || 'Trainee';
  const taskOf = (id) => (tasks || []).find((t) => t.id === id);

  return {
    role: 'admin',
    profile: { id: 'admin', full_name: settings.admin_name || 'Admin Officer' },
    settings: {
      program_name: settings.program_name,
      batch_name: settings.batch_name,
      admin_email: settings.admin_email,
      admin_whatsapp: settings.admin_whatsapp,
    },
    serverNow: now.toISOString(),
    counts: {
      trainees: (trainees || []).length,
      active_tasks: (tasks || []).filter((t) => new Date(t.deadline) >= now).length,
      pending_reviews: pending.length,
      overdue: overdueCount,
    },
    today: {
      deadlines: (tasks || [])
        .filter((t) => isSamePktDay(t.deadline, now))
        .map((t) => ({ id: t.id, title: t.title, deadline: t.deadline })),
      pending: pending.slice(0, 8).map((s) => ({
        id: s.id,
        trainee: nameOf(s.trainee_id),
        task: taskOf(s.task_id)?.title || 'Task',
        submitted_at: s.submitted_at,
        is_late: s.is_late,
      })),
      events: (events || [])
        .filter((e) => isSamePktDay(e.starts_at, now))
        .map((e) => ({ id: e.id, title: e.title, type: e.type, starts_at: e.starts_at })),
    },
    recent_activity: activity || [],
    at_risk: missed.slice(0, 12),
  };
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    const settings = await getSettings();
    const payload =
      actor.role === 'admin' ? await adminView(settings) : await traineeView(actor, settings);
    return res.status(200).json(payload);
  } catch (err) {
    console.error('dashboard error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
