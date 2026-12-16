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

    const [{ data: profiles }, { data: tasks }, { data: submissions }, { data: events }] =
      await Promise.all([
        supabase.from('profiles').select('*').eq('role', 'trainee').eq('is_hidden', false),
        supabase.from('tasks').select('*').order('deadline'),
        supabase.from('submissions').select('*').order('submitted_at', { ascending: false }),
        supabase.from('events').select('*').order('starts_at'),
      ]);
    const [{ data: assignments }, { data: attendance }, { data: ledger }, { data: subFiles }, { data: taskFiles }, { data: eventScores }, { data: sessionScores }, { data: speechScores }] =
      await Promise.all([
        supabase.from('task_assignments').select('*'),
        supabase.from('attendance').select('*'),
        supabase.from('points_ledger').select('*'),
        supabase.from('submission_files').select('id,submission_id,file_name,size_bytes,provider,storage_path,uploaded_at'),
        supabase.from('task_files').select('*'),
        supabase.from('event_attendance').select('trainee_id,attended,points_awarded'),
        supabase.from('session_attendance').select('trainee_id,attended,points_awarded'),
        supabase.from('speech_scores').select('trainee_id,points_awarded'),
      ]);

    const nameOf = (id) => (profiles || []).find((p) => p.id === id)?.full_name || 'Deleted trainee';
    const taskOf = (id) => (tasks || []).find((t) => t.id === id);
    const eventOf = (id) => (events || []).find((e) => e.id === id);

    // Overall grade summary per trainee (used by the Progress tab and reports).
    const summary = (profiles || []).map((p) => {
      const mine = (submissions || []).filter((s) => s.trainee_id === p.id);
      const approved = mine.filter((s) => s.status === 'approved');
      const myLedger = (ledger || []).filter((l) => l.trainee_id === p.id);
      const assigned = (assignments || []).filter((a) => a.trainee_id === p.id);
      const present = (attendance || []).filter(
        (a) => a.trainee_id === p.id && a.status === 'present'
      );
      const approvedTaskIds = new Set(approved.map((s) => s.task_id));
      const gradeCounts = { 'A+': 0, A: 0, B: 0, C: 0, D: 0, Pass: 0 };
      approved.forEach((s) => {
        if (gradeCounts[s.grade] !== undefined) gradeCounts[s.grade] += 1;
      });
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
        grade_counts: gradeCounts,
        attendance_present: present.length,
        task_points: approved.reduce((sum, row) => sum + Math.max(0, Math.min(5, row.points_awarded ?? row.awarded_points ?? 0)), 0),
        event_points: (eventScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
        session_points: (sessionScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
        speaking_topic_points: (speechScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
        attendance_points: (eventScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0)
          + (sessionScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
        leaderboard_points: approved.reduce((sum, row) => sum + Math.max(0, Math.min(5, row.points_awarded ?? row.awarded_points ?? 0)), 0)
          + (sessionScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0)
          + (speechScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
        total_points: approved.reduce((sum, row) => sum + Math.max(0, Math.min(5, row.points_awarded ?? row.awarded_points ?? 0)), 0)
          + (sessionScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0)
          + (speechScores || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points_awarded || 0), 0),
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
            grade: approvedSub?.grade || null,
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
        submissions: mine.map((s) => ({
          ...s,
          task_title: taskOf(s.task_id)?.title || '',
          files: (subFiles || []).filter((f) => f.submission_id === s.id),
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
      submissions: (submissions || []).map((s) => ({
        ...s,
        trainee_name: nameOf(s.trainee_id),
        task_title: taskOf(s.task_id)?.title || '',
        files: (subFiles || [])
          .filter((f) => f.submission_id === s.id)
          .map((f) => f.file_name),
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
