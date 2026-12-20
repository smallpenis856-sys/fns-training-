// Reports + exports for the Admin Officer (Excel / PDF are generated in the browser
// from this data, and "Export all data" uses the same payload).
import supabase from './db-client.js';
import { applyCors, handleOptions } from '../server/lib/util.js';
import { requireAdmin } from '../server/lib/auth.js';
import { getLeaderboard } from '../server/lib/points.js';

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const type = req.query.type || 'full';

    const isSummary = type === 'summary';

    const [{ data: profiles }, { data: tasks }, { data: submissions }, { data: events }] =
      await Promise.all([
        supabase.from('profiles').select('id,full_name,username,real_email,is_deleted,created_at').eq('role', 'trainee').eq('is_hidden', false),
        isSummary
          ? supabase.from('tasks').select('id,title,deadline').order('deadline')
          : supabase.from('tasks').select('*').order('deadline'),
        isSummary
          ? supabase.from('submissions').select('id,task_id,trainee_id,status,is_late,submitted_at').order('submitted_at', { ascending: false })
          : supabase.from('submissions').select('*').order('submitted_at', { ascending: false }),
        isSummary
          ? Promise.resolve({ data: [] })
          : supabase.from('events').select('*').order('starts_at'),
      ]);
    const [{ data: assignments }, { data: attendance }, { data: ledger }, { data: subFiles }, { data: taskFiles }] =
      await Promise.all([
        supabase.from('task_assignments').select(isSummary ? 'task_id,trainee_id' : '*'),
        supabase.from('attendance').select(isSummary ? 'trainee_id,status' : '*'),
        supabase.from('points_ledger').select(isSummary ? 'trainee_id,source_type,points' : '*'),
        isSummary
          ? Promise.resolve({ data: [] })
          : supabase.from('submission_files').select('id,submission_id,file_name,size_bytes,provider,storage_path,uploaded_at'),
        isSummary ? Promise.resolve({ data: [] }) : supabase.from('task_files').select('*'),
      ]);

    const profileNameById = new Map((profiles || []).map((p) => [p.id, p.full_name]));
    const taskById = new Map((tasks || []).map((t) => [t.id, t]));
    const eventById = new Map((events || []).map((e) => [e.id, e]));
    const nameOf = (id) => profileNameById.get(id) || 'Deleted trainee';
    const taskOf = (id) => taskById.get(id);
    const eventOf = (id) => eventById.get(id);
    const filesBySubmission = new Map();
    (subFiles || []).forEach((f) => {
      if (!filesBySubmission.has(f.submission_id)) filesBySubmission.set(f.submission_id, []);
      filesBySubmission.get(f.submission_id).push(f);
    });

    // Overall performance and points summary per trainee (used by the Progress tab and reports).
    const groupByTrainee = (rows) => {
      const map = new Map();
      (rows || []).forEach((row) => {
        if (!map.has(row.trainee_id)) map.set(row.trainee_id, []);
        map.get(row.trainee_id).push(row);
      });
      return map;
    };
    const subsByTrainee = groupByTrainee(submissions);
    const ledgerByTrainee = groupByTrainee(ledger);
    const assignmentsByTrainee = groupByTrainee(assignments);
    const attendanceByTrainee = groupByTrainee(attendance);
    const summary = (profiles || []).map((p) => {
      const mine = subsByTrainee.get(p.id) || [];
      const approved = mine.filter((s) => s.status === 'approved');
      const myLedger = ledgerByTrainee.get(p.id) || [];
      const assigned = assignmentsByTrainee.get(p.id) || [];
      const present = (attendanceByTrainee.get(p.id) || []).filter((a) => a.status === 'present');
      const approvedTaskIds = new Set(approved.map((s) => s.task_id));
      return {
        trainee_id: p.id,
        full_name: p.full_name,
        username: p.username,
        real_email: p.real_email,
        is_deleted: p.is_deleted,
        assigned_tasks: assigned.length,
        approved_tasks: approvedTaskIds.size,
        submitted_count: mine.length,
        late_count: mine.filter((s) => s.is_late).length,
        rejected_count: mine.filter((s) => s.status === 'rejected').length,
        pending_count: mine.filter((s) => s.status === 'submitted').length,
        attendance_present: present.length,
        task_points: myLedger
          .filter((l) => l.source_type === 'task')
          .reduce((s, l) => s + (l.points || 0), 0),
        attendance_points: myLedger
          .filter((l) => l.source_type === 'attendance')
          .reduce((s, l) => s + (l.points || 0), 0),
        total_points: myLedger.reduce((s, l) => s + (l.points || 0), 0),
      };
    });

    if (type === 'summary') {
      return res.status(200).json({
        summary,
        tasks: tasks || [],
        leaderboard: await getLeaderboard(),
      });
    }

    if (type === 'progress') {
      const traineeId = req.query.traineeId;
      const profile = (profiles || []).find((p) => p.id === traineeId);
      if (!profile) return res.status(404).json({ error: 'Trainee not found.' });
      const mine = (submissions || []).filter((s) => s.trainee_id === traineeId);
      const assignedIds = (assignments || [])
        .filter((a) => a.trainee_id === traineeId)
        .map((a) => a.task_id);
      const tasksDetail = (tasks || [])
        .filter((t) => assignedIds.includes(t.id))
        .map((t) => {
          const tSubs = mine.filter((s) => s.task_id === t.id);
          const approvedSub = tSubs.find((s) => s.status === 'approved');
          const latest = tSubs[0] || null;
          const points = (ledger || []).find(
            (l) => l.trainee_id === traineeId && l.source_type === 'task' && l.task_id === t.id
          );
          return {
            task_id: t.id,
            title: t.title,
            deadline: t.deadline,
            submissions: tSubs.length,
            status: approvedSub
              ? 'approved'
              : tSubs.some((s) => s.status === 'submitted')
              ? 'submitted'
              : tSubs.some((s) => s.status === 'rejected')
              ? 'rejected'
              : 'pending',
            is_late: tSubs.some((s) => s.is_late),
            last_submitted_at: latest?.submitted_at || null,
            points: points?.points || 0,
            points_reason: points?.reason || '',
          };
        });
      const attendanceDetail = (attendance || [])
        .filter((a) => a.trainee_id === traineeId)
        .map((a) => ({
          event_id: a.event_id,
          title: eventOf(a.event_id)?.title || 'Event',
          type: eventOf(a.event_id)?.type || '',
          starts_at: eventOf(a.event_id)?.starts_at || null,
          status: a.status,
        }));
      return res.status(200).json({
        profile: {
          id: profile.id,
          full_name: profile.full_name,
          username: profile.username,
          real_email: profile.real_email,
          is_deleted: profile.is_deleted,
          created_at: profile.created_at,
        },
        summary: summary.find((s) => s.trainee_id === traineeId),
        tasks: tasksDetail,
        attendance: attendanceDetail,
        points: (ledger || []).filter((l) => l.trainee_id === traineeId),
        submissions: mine.map(({ grade: _grade, ...s }) => ({
          ...s,
          task_title: taskOf(s.task_id)?.title || '',
          files: filesBySubmission.get(s.id) || [],
        })),
      });
    }

    // type === 'full' — everything needed for Excel / PDF / CSV exports.
    return res.status(200).json({
      generated_at: new Date().toISOString(),
      trainees: (profiles || []).map((p) => ({
        id: p.id,
        full_name: p.full_name,
        username: p.username,
        real_email: p.real_email,
        is_deleted: p.is_deleted,
        created_at: p.created_at,
      })),
      tasks: tasks || [],
      task_files: taskFiles || [],
      assignments: assignments || [],
      submissions: (submissions || []).map(({ grade: _grade, ...s }) => ({
        ...s,
        trainee_name: nameOf(s.trainee_id),
        task_title: taskOf(s.task_id)?.title || '',
        files: (filesBySubmission.get(s.id) || []).map((f) => f.file_name),
      })),
      attendance: (attendance || []).map((a) => ({
        ...a,
        trainee_name: nameOf(a.trainee_id),
        event_title: eventOf(a.event_id)?.title || '',
        event_type: eventOf(a.event_id)?.type || '',
        starts_at: eventOf(a.event_id)?.starts_at || null,
      })),
      points: (ledger || []).map((l) => ({
        ...l,
        trainee_name: nameOf(l.trainee_id),
        task_title: l.task_id ? taskOf(l.task_id)?.title || '' : '',
        event_title: l.event_id ? eventOf(l.event_id)?.title || '' : '',
      })),
      events: events || [],
      summary,
      leaderboard: await getLeaderboard(),
    });
  } catch (err) {
    console.error('reports error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
