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

function addPktDays(day, count) {
  const date = new Date(`${day}T12:00:00+05:00`);
  date.setUTCDate(date.getUTCDate() + count);
  return pktDateString(date);
}

async function traineeView(actor, settings) {
  const { data: assignments } = await supabase
    .from('task_assignments')
    .select('task_id')
    .eq('trainee_id', actor.id);
  const taskIds = (assignments || []).map((a) => a.task_id);

  const [{ data: tasks }, { data: submissions }, { data: events }, { data: attendance }, { data: rsvps }, { data: notificationReads }, { data: files }, { data: ledger }, leaderboard] =
    await Promise.all([
      taskIds.length
        ? supabase.from('tasks').select('id,title,description,deadline,default_points,created_at,approval_status,send_email_on_publish,email_sent_at').in('id', taskIds).order('deadline')
        : Promise.resolve({ data: [] }),
      supabase
        .from('submissions')
        .select('id,task_id,is_late,status,feedback,note,submitted_at,reviewed_at,is_historical,historical_label,awarded_points,points_awarded,points_is_custom')
        .eq('trainee_id', actor.id)
        .order('submitted_at', { ascending: false }),
      supabase.from('events').select('id,type,title,starts_at,announcement_date,announcement_time,message,speaker_name,image_url,location,venue,meeting_link,recipient_ids,approval_status,send_email_on_publish,email_sent_at,feedback_enabled,created_at,is_pinned').order('is_pinned', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('attendance').select('event_id,status').eq('trainee_id', actor.id),
      supabase.from('event_rsvps').select('event_id,status').eq('trainee_id', actor.id),
      supabase.from('notification_reads').select('notification_id').eq('trainee_id', actor.id),
      taskIds.length
        ? supabase.from('task_files').select('id,task_id,file_name,storage_path,mime_type,size_bytes,is_main').in('task_id', taskIds).order('id')
        : Promise.resolve({ data: [] }),
      supabase.from('points_ledger').select('id,trainee_id,source_type,task_id,event_id,submission_id,points,reason,updated_at').eq('trainee_id', actor.id),
      getLeaderboard(),
    ]);

  const mySubs = submissions || [];
  // File details for the trainee's own submissions so they can see (and
  // preview) exactly what they sent. No storage paths are exposed here —
  // preview links come from /api/submissions?action=file-url on demand.
  const mySubIds = mySubs.map((s) => s.id);
  const { data: mySubFiles } = mySubIds.length
    ? await supabase.from('submission_files').select('id,submission_id,file_name,mime_type,size_bytes,provider,drive_file_id,uploaded_at').in('submission_id', mySubIds).order('id')
    : { data: [] };
  const enrichedTasks = (tasks || []).map((t) => {
    const taskSubs = mySubs.filter((s) => s.task_id === t.id);
    // Locked only while a submission is awaiting review or approved.
    // A rejected submission unlocks the task so it can be done again.
    const locked = taskSubs.some((s) => s.status === 'submitted' || s.status === 'approved');
    const historicalSubmission = taskSubs.find((submission) => submission.is_historical);
    return {
    ...t,
    title: locked && !historicalSubmission ? 'Submitted Assignment' : t.title,
    description: locked && !historicalSubmission ? null : t.description,
    files: locked ? [] : (files || []).filter((f) => f.task_id === t.id),
    submissions: taskSubs
      .map(({ id, task_id, status, is_late, feedback, note, submitted_at, reviewed_at, is_historical, historical_label, awarded_points, points_awarded, points_is_custom }) => ({
        id, task_id, status, is_late, feedback: feedback ?? null, note: note ?? null, submitted_at, reviewed_at, is_historical, historical_label, awarded_points, points_awarded, points_is_custom,
        files: (mySubFiles || []).filter((f) => f.submission_id === id),
      })),
    };
  });

  const approved = mySubs.filter((s) => s.status === 'approved');
  const approvedTaskIds = new Set(approved.map((s) => s.task_id));
  const studentEvents = await Promise.all((events || []).filter((e) => e.type === 'professional_visit' || !e.recipient_ids || e.recipient_ids.includes(actor.id)).map(async (event) => ({
    ...event,
    image_url: event.image_url ? await getEventImageViewUrl(event.image_url) : null,
    my_attendance: (attendance || []).find((a) => a.event_id === event.id)?.status || null,
    my_rsvp: (rsvps || []).find((rsvp) => rsvp.event_id === event.id)?.status || null,
  })));

  let pendingFeedbackEvents = [];
  if (actor.is_lahore === true && actor.enrollment_status === 'active') {
    const todayPkt = pktDateString(new Date());
    const joinedPkt = actor.created_at ? pktDateString(new Date(actor.created_at)) : todayPkt;
    const candidateEvents = (events || []).filter((event) => event.type === 'professional_visit'
      && event.feedback_enabled === true && event.approval_status === 'approved'
      && joinedPkt <= pktDateString(new Date(event.starts_at))
      && todayPkt >= addPktDays(pktDateString(new Date(event.starts_at)), 1));
    if (candidateEvents.length) {
      const { data: submitted, error: feedbackError } = await supabase.from('event_feedback').select('event_id').eq('trainee_id', actor.id).in('event_id', candidateEvents.map((event) => event.id));
      if (feedbackError) throw feedbackError;
      const submittedIds = new Set((submitted || []).map((row) => row.event_id));
      pendingFeedbackEvents = candidateEvents.filter((event) => !submittedIds.has(event.id)).map((event) => ({ id: event.id, title: event.title, event_date: event.starts_at }));
    }
  }

  const progress = {
    approved_tasks: approvedTaskIds.size,
    late_count: mySubs.filter((s) => s.is_late).length,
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
    profile: { id: actor.id, full_name: actor.full_name, username: actor.username, is_lahore: actor.is_lahore === true },
    settings: publicSettings(settings),
    serverNow: new Date().toISOString(),
    tasks: enrichedTasks,
    events: studentEvents,
    notification_reads: (notificationReads || []).map((row) => row.notification_id),
    pending_feedback_events: pendingFeedbackEvents,
    progress,
    leaderboard: leaderboard.map((row) => ({
      rank: row.rank,
      full_name: row.full_name,
      enrollment_status: row.enrollment_status,
      points: row.points,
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
    { data: taskRows },
  ] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'trainee').eq('is_deleted', false).eq('is_hidden', false),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).gte('deadline', now.toISOString()),
    supabase.from('submissions').select('id,task_id,trainee_id,status,is_late,submitted_at', { count: 'exact' }).eq('status', 'submitted').order('submitted_at', { ascending: true }).limit(8),
    supabase.from('tasks').select('id,title,deadline').gte('deadline', startOfDay).lt('deadline', endOfDay).order('deadline').limit(20),
    supabase.from('events').select('id,title,type,starts_at').gte('starts_at', startOfDay).lt('starts_at', endOfDay).order('starts_at').limit(20),
    supabase.from('tasks').select('id,title,deadline').lt('deadline', now.toISOString()).limit(1000),
  ]);

  const taskById = new Map((taskRows || []).map((task) => [task.id, task]));
  const pendingTaskIds = [...new Set((pending || []).map((submission) => submission.task_id))];
  if (pendingTaskIds.length) {
    const { data: pendingTasks } = await supabase.from('tasks').select('id,title').in('id', pendingTaskIds);
    (pendingTasks || []).forEach((task) => taskById.set(task.id, task));
  }
  // Only rows tied to the tasks above can affect the overdue count or the
  // pending names, so fetch those instead of whole tables. The pending-task
  // merge runs first, keeping this identical to the old whole-table result.
  const relevantTaskIds = [...taskById.keys()];
  const pendingTraineeIds = [...new Set((pending || []).map((submission) => submission.trainee_id))];
  const [{ data: assignments }, { data: allSubmissions }, { data: pendingProfiles }] = await Promise.all([
    relevantTaskIds.length
      ? supabase.from('task_assignments').select('task_id,trainee_id').in('task_id', relevantTaskIds)
      : Promise.resolve({ data: [] }),
    relevantTaskIds.length
      ? supabase.from('submissions').select('task_id,trainee_id').in('task_id', relevantTaskIds)
      : Promise.resolve({ data: [] }),
    pendingTraineeIds.length
      ? supabase.from('profiles').select('id,full_name').eq('is_deleted', false).eq('is_hidden', false).in('id', pendingTraineeIds)
      : Promise.resolve({ data: [] }),
  ]);
  const profileById = new Map((pendingProfiles || []).map((profile) => [profile.id, profile.full_name || 'Trainee']));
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
    if (req.query.part === 'keep-alive') {
      // Daily Vercel Cron ping (see vercel.json). One cheap head-count query
      // counts as Supabase project activity, so the free-tier project never
      // pauses from inactivity. Guarded by CRON_SECRET: Vercel Cron sends it
      // as Authorization: Bearer automatically; x-cron-secret also accepted.
      const expected = process.env.CRON_SECRET || '';
      const bearerOk = expected !== '' && String(req.headers.authorization || '') === `Bearer ${expected}`;
      const headerOk = expected !== '' && req.headers['x-cron-secret'] === expected;
      if (!bearerOk && !headerOk) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const { error } = await supabase.from('profiles').select('id', { count: 'exact', head: true });
      if (error) throw error;
      return res.status(200).json({ ok: true, at: new Date().toISOString() });
    }

    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    if (req.method === 'POST' && req.query.part === 'notification-read') {
      if (actor.role !== 'trainee') return res.status(403).json({ error: 'Trainee access required.' });
      const notificationId = String(req.body?.notificationId || '').trim();
      if (!/^(task|event|comment):\d+$/.test(notificationId)) return res.status(400).json({ error: 'Invalid notification.' });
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

    if (req.query.part === 'marks') {
      if (actor.role !== 'trainee') return res.status(403).json({ error: 'Trainee access required.' });
      const { data: marks, error } = await supabase
        .from('weekly_marks')
        .select('trainee_id,week,task_marks,session_marks,debate_marks')
        .eq('trainee_id', actor.id)
        .order('week', { ascending: true });
      if (error) throw error;
      const rows = marks || [];
      const totals = {
        tasks: rows.reduce((sum, m) => sum + (m.task_marks || 0), 0),
        sessionsDebate: rows.reduce((sum, m) => sum + (m.session_marks || 0), 0),
        performance: rows.reduce((sum, m) => sum + (m.debate_marks || 0), 0),
      };
      totals.overall = totals.tasks + totals.sessionsDebate + totals.performance;
      return res.status(200).json({ marks: rows, totals });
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
