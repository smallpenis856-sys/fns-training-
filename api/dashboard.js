// One aggregated payload per role so the dashboards load with a single request.
import supabase from './db-client.js';
import { applyCors, handleOptions, pktDateString } from '../server/lib/util.js';
import { getActor } from '../server/lib/auth.js';
import { getSettings, publicSettings } from '../server/lib/settings.js';
import { getLeaderboard } from '../server/lib/points.js';
import { getEventImageViewUrl } from '../server/lib/upload.js';

function isSamePktDay(iso, iso2) {
  return pktDateString(new Date(iso)) === pktDateString(new Date(iso2));
}

async function traineeView(actor, settings) {
  const { data: assignments } = await supabase
    .from('task_assignments')
    .select('task_id')
    .eq('trainee_id', actor.id);
  const taskIds = (assignments || []).map((a) => a.task_id);

  const [{ data: tasks }, { data: submissions }, { data: events }, { data: attendance }, { data: rsvps }, { data: notificationReads }, { data: eventScores }, { data: sessionScores }, { data: speechScores }, leaderboard] =
    await Promise.all([
      taskIds.length
        ? supabase.from('tasks').select('*').in('id', taskIds).order('deadline')
        : Promise.resolve({ data: [] }),
      supabase
        .from('submissions')
        .select('id,task_id,is_late,status,grade,submitted_at,reviewed_at,is_historical,historical_label,awarded_points,points_awarded,points_is_custom')
        .eq('trainee_id', actor.id)
        .order('submitted_at', { ascending: false }),
      supabase.from('events').select('*').order('is_pinned', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('attendance').select('event_id,status').eq('trainee_id', actor.id),
      supabase.from('event_rsvps').select('event_id,status').eq('trainee_id', actor.id),
      supabase.from('notification_reads').select('notification_id').eq('trainee_id', actor.id),
      supabase.from('event_attendance').select('event_id,attended,points_awarded').eq('trainee_id', actor.id),
      supabase.from('session_attendance').select('session_id,points_awarded').eq('trainee_id', actor.id),
      supabase.from('speech_scores').select('speech_id,points_awarded').eq('trainee_id', actor.id),
      getLeaderboard(),
    ]);

  const { data: files } = taskIds.length
    ? await supabase.from('task_files').select('*').in('task_id', taskIds).order('id')
    : { data: [] };
  const { data: ledger } = await supabase
    .from('points_ledger')
    .select('*')
    .eq('trainee_id', actor.id);

  const mySubs = submissions || [];
  const enrichedTasks = (tasks || []).map((t) => {
    const taskSubs = mySubs.filter((s) => s.task_id === t.id);
    const locked = taskSubs.length > 0;
    const historicalSubmission = taskSubs.find((submission) => submission.is_historical);
    return {
    ...t,
    title: locked && !historicalSubmission ? 'Submitted Assignment' : t.title,
    description: locked && !historicalSubmission ? null : t.description,
    files: locked ? [] : (files || []).filter((f) => f.task_id === t.id),
    submissions: taskSubs
      .map(({ id, task_id, status, is_late, grade, submitted_at, reviewed_at, is_historical, historical_label, awarded_points, points_awarded, points_is_custom }) => ({
        id, task_id, status, is_late, grade, submitted_at, reviewed_at, is_historical, historical_label, awarded_points, points_awarded, points_is_custom, files: [],
      })),
    };
  });

  const approved = mySubs.filter((s) => s.status === 'approved');
  const gradeCounts = { 'A+': 0, A: 0, B: 0, C: 0, D: 0, Pass: 0 };
  approved.forEach((s) => {
    if (gradeCounts[s.grade] !== undefined) gradeCounts[s.grade] += 1;
  });
  const approvedTaskIds = new Set(approved.map((s) => s.task_id));
  const studentEvents = await Promise.all((events || []).filter((e) => e.approval_status === 'approved' && (!e.recipient_ids || e.recipient_ids.includes(actor.id))).map(async (event) => ({
    ...event,
    image_url: event.image_url ? await getEventImageViewUrl(event.image_url) : null,
    my_attendance: (attendance || []).find((a) => a.event_id === event.id)?.status || null,
    my_rsvp: (rsvps || []).find((rsvp) => rsvp.event_id === event.id)?.status || null,
  })));

  const progress = {
    approved_tasks: approvedTaskIds.size,
    late_count: mySubs.filter((s) => s.is_late).length,
    grade_counts: gradeCounts,
    task_points: approved.reduce((sum, row) => sum + Math.max(0, Math.min(5, row.points_awarded ?? row.awarded_points ?? 0)), 0),
    event_points: (eventScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
    session_points: (sessionScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
    speaking_topic_points: (speechScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
    leaderboard_points: approved.reduce((sum, row) => sum + Math.max(0, Math.min(5, row.points_awarded ?? row.awarded_points ?? 0)), 0)
      + (sessionScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0)
      + (speechScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
    total_points: approved.reduce((sum, row) => sum + Math.max(0, Math.min(5, row.points_awarded ?? row.awarded_points ?? 0)), 0)
      + (sessionScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0)
      + (speechScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
    event_attendance_count: (eventScores || []).filter((row) => row.attended).length,
    attendance_points: (eventScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0)
      + (sessionScores || []).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
    points_detail: ledger || [],
  };

  return {
    role: 'trainee',
    profile: { id: actor.id, full_name: actor.full_name, username: actor.username },
    settings: publicSettings(settings),
    serverNow: new Date().toISOString(),
    tasks: enrichedTasks,
    events: studentEvents,
    notification_reads: (notificationReads || []).map((row) => row.notification_id),
    progress,
    leaderboard: leaderboard.map((row) => ({
      rank: row.rank,
      full_name: row.full_name,
      enrollment_status: row.enrollment_status,
      points: row.leaderboard_points,
      leaderboard_points: row.leaderboard_points,
      is_me: row.trainee_id === actor.id,
    })),
  };
}

async function adminView(settings) {
  const now = new Date();
  const today = pktDateString(now);
  const startOfDay = new Date(`${today}T00:00:00+05:00`).toISOString();
  const endOfDay = new Date(new Date(startOfDay).getTime() + 86400000).toISOString();
  const [
    { count: traineeCount },
    { count: activeTaskCount },
    { count: pendingCount, data: pending },
    { data: deadlines },
    { data: events },
    { data: assignments },
    { data: allSubmissions },
    { data: taskRows },
    { data: profileRows },
  ] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'trainee').eq('is_deleted', false).eq('is_hidden', false),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).gte('deadline', now.toISOString()),
    supabase.from('submissions').select('id,task_id,trainee_id,status,is_late,submitted_at', { count: 'exact' }).eq('status', 'submitted').order('submitted_at', { ascending: true }).limit(8),
    supabase.from('tasks').select('id,title,deadline').gte('deadline', startOfDay).lt('deadline', endOfDay).order('deadline').limit(20),
    supabase.from('events').select('id,title,type,starts_at').gte('starts_at', startOfDay).lt('starts_at', endOfDay).order('starts_at').limit(20),
    supabase.from('task_assignments').select('task_id,trainee_id'),
    supabase.from('submissions').select('task_id,trainee_id'),
    supabase.from('tasks').select('id,title,deadline').lt('deadline', now.toISOString()).limit(1000),
    supabase.from('profiles').select('id,full_name').eq('is_deleted', false).eq('is_hidden', false),
  ]);

  const taskById = new Map((taskRows || []).map((task) => [task.id, task]));
  const pendingTaskIds = [...new Set((pending || []).map((submission) => submission.task_id))];
  if (pendingTaskIds.length) {
    const { data: pendingTasks } = await supabase.from('tasks').select('id,title').in('id', pendingTaskIds);
    (pendingTasks || []).forEach((task) => taskById.set(task.id, task));
  }
  const profileById = new Map((profileRows || []).map((profile) => [profile.id, profile.full_name || 'Trainee']));
  const allSubmitted = new Set((allSubmissions || []).map((s) => `${s.task_id}:${s.trainee_id}`));
  let overdueCount = 0;
  for (const assignment of assignments || []) {
    const task = taskById.get(assignment.task_id);
    if (task && !allSubmitted.has(`${assignment.task_id}:${assignment.trainee_id}`)) overdueCount += 1;
  }
  const pendingItems = (pending || []).map((s) => ({
    id: s.id,
    trainee: profileById.get(s.trainee_id) || 'Trainee',
    task: taskById.get(s.task_id)?.title || 'Task',
    submitted_at: s.submitted_at,
    is_late: s.is_late,
  }));

  return {
    role: 'admin',
    profile: { id: 'admin', full_name: settings.admin_name || 'Admin Officer' },
    settings: { program_name: settings.program_name, batch_name: settings.batch_name, admin_email: settings.admin_email, admin_whatsapp: settings.admin_whatsapp },
    serverNow: now.toISOString(),
    counts: { trainees: traineeCount || 0, active_tasks: activeTaskCount || 0, pending_reviews: pendingCount || 0, overdue: overdueCount },
    today: {
      deadlines: deadlines || [],
      pending: pendingItems,
      events: events || [],
    },
  };
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    if (req.method === 'POST' && req.query.part === 'notification-read') {
      if (actor.role !== 'trainee') return res.status(403).json({ error: 'Trainee access required.' });
      const notificationId = String(req.body?.notificationId || '').trim();
      if (!/^(task|event):\d+$/.test(notificationId)) return res.status(400).json({ error: 'Invalid notification.' });
      const { error } = await supabase.from('notification_reads').upsert(
        { trainee_id: actor.id, notification_id: notificationId },
        { onConflict: 'trainee_id,notification_id', ignoreDuplicates: true }
      );
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

    if (req.query.part === 'pending-count') {
      if (actor.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
      const { count, error } = await supabase
        .from('submissions')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'submitted');
      if (error) throw error;
      return res.status(200).json({ pending_reviews: count || 0 });
    }

    const settings = await getSettings();
    const payload =
      actor.role === 'admin' ? await adminView(settings) : await traineeView(actor, settings);
    return res.status(200).json(payload);
  } catch (err) {
    console.error('dashboard error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
