// Trainee account management — Admin Officer only.
// No public signup: every trainee account is created here.
import supabase from './db-client.js';
import { applyCors, handleOptions, isValidEmail, isValidUsername, normalizeUsername, randomPassword, authEmailFor } from '../server/lib/util.js';
import { logActivity, requireAdmin } from '../server/lib/auth.js';
import { decryptSecret, encryptSecret } from '../server/lib/crypto.js';
import { recomputeTaskPoints } from '../server/lib/points.js';
import { calculateTaskSessionPoints, decodeWeeklyLedger, clampTaskPoints, isMondayDate } from '../server/lib/weeklyPoints.js';

async function usernameTaken(username, exceptId = null) {
  const { data } = await supabase
    .from('profiles')
    .select('id')
    .eq('username', username)
    .maybeSingle();
  if (!data) return false;
  return data.id !== exceptId;
}

async function createTrainee({ fullName, realEmail, username, password, rollNumber = '', batch = '', department = '' }) {
  const authEmail = authEmailFor(username);
  const { data: created, error } = await supabase.auth.admin.createUser({
    email: authEmail,
    password,
    email_confirm: true,
  });
  if (error || !created?.user) {
    throw new Error(error?.message || 'Could not create the login account.');
  }
  const { error: profileError } = await supabase.from('profiles').insert({
    id: created.user.id,
    role: 'trainee',
    username,
    auth_email: authEmail,
    real_email: realEmail,
    full_name: fullName,
    roll_number: rollNumber,
    batch,
    department,
  });
  if (profileError) {
    await supabase.auth.admin.deleteUser(created.user.id);
    throw new Error(profileError.message);
  }
  await supabase.from('credentials').insert({
    profile_id: created.user.id,
    encrypted_password: encryptSecret(password),
  });
  return { id: created.user.id, full_name: fullName, real_email: realEmail, username, roll_number: rollNumber, batch, department };
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const action = req.query.action;

    if (req.method === 'GET') {
      if (action === 'weekly-points') {
        const weekStart = String(req.query.weekStart || '');
        if (!isMondayDate(weekStart)) return res.status(400).json({ error: 'Choose a Monday as the week start.' });
        const [{ data: trainees, error: traineeError }, { data: saved, error: savedError }] = await Promise.all([
          supabase.from('profiles').select('id,full_name,username').eq('role', 'trainee').eq('is_deleted', false).eq('is_hidden', false).eq('enrollment_status', 'active').order('full_name'),
          supabase.from('points_ledger').select('trainee_id,points,reason').like('reason', `weekly_%_points:${weekStart}`),
        ]);
        if (traineeError || savedError) throw traineeError || savedError;
        const byTrainee = new Map(decodeWeeklyLedger(saved || []).map((row) => [row.trainee_id, row]));
        return res.status(200).json({ week_start: weekStart, entries: (trainees || []).map((trainee) => ({ ...trainee, task_points: byTrainee.get(trainee.id)?.task_points ?? 0, session_points: byTrainee.get(trainee.id)?.session_points ?? 0 })) });
      }
      if (action === 'password') {
        const id = req.query.id;
        const { data } = await supabase
          .from('credentials')
          .select('encrypted_password')
          .eq('profile_id', id)
          .maybeSingle();
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'password_shown',
          detail: `Showed the password of a trainee account`,
        });
        return res.status(200).json({ password: decryptSecret(data?.encrypted_password) });
      }

      if (action === 'past-tasks') {
        const traineeId = String(req.query.traineeId || '');
        const { data: trainee } = await supabase.from('profiles').select('id,full_name').eq('id', traineeId).eq('role', 'trainee').eq('is_deleted', false).eq('is_hidden', false).maybeSingle();
        if (!trainee) return res.status(404).json({ error: 'Trainee not found.' });
        const [{ data: tasks, error: taskError }, { data: submissions, error: submissionError }, { data: assignments, error: assignmentError }, { data: ledger, error: ledgerError }] = await Promise.all([
          supabase.from('tasks').select('id,title,description,deadline,approval_status,default_points').eq('approval_status', 'approved').order('deadline', { ascending: false }),
          supabase.from('submissions').select('id,task_id,status,submitted_at,reviewed_at,is_late,grade,is_historical,historical_label,awarded_points,points_awarded,points_is_custom').eq('trainee_id', traineeId).order('submitted_at', { ascending: false }),
          supabase.from('task_assignments').select('task_id').eq('trainee_id', traineeId),
          supabase.from('points_ledger').select('task_id,points').eq('trainee_id', traineeId).eq('source_type', 'task'),
        ]);
        if (taskError || submissionError || assignmentError || ledgerError) throw taskError || submissionError || assignmentError || ledgerError;
        const byTask = new Map((submissions || []).map((submission) => [submission.task_id, submission]));
        const pointsByTask = new Map();
        (ledger || []).forEach((row) => pointsByTask.set(row.task_id, (pointsByTask.get(row.task_id) || 0) + (row.points || 0)));
        return res.status(200).json({
          trainee,
          tasks: (tasks || []).map((task) => ({ ...task, submission: byTask.get(task.id) || null })),
          assigned_tasks: (tasks || []).filter((task) => (assignments || []).some((assignment) => assignment.task_id === task.id)).map((task) => ({ ...task, submission: byTask.get(task.id) || null, task_points: pointsByTask.get(task.id) ?? null })),
          completed_count: (submissions || []).filter((submission) => ['approved', 'graded'].includes(submission.status)).length,
        });
      }

      const q = String(req.query.q || '').trim();
      let query = supabase
        .from('profiles')
        .select('id,full_name,username,real_email,roll_number,batch,department,enrollment_status,created_at,is_deleted')
        .eq('role', 'trainee')
        .eq('is_hidden', false);
      if (req.query.include_removed !== 'true') query = query.eq('is_deleted', false);
      query = query.order('full_name', { ascending: true });
      if (q) query = query.ilike('full_name', `%${q}%`);
      const { data: trainees, error } = await query;
      if (error) throw error;

      const ids = (trainees || []).map((t) => t.id);
      const [{ data: subs }, { data: eventScores }, { data: sessionScores }, { data: speechScores }, { data: pointTasks }, { data: sessionEvents }, { data: weeklyScores }] = ids.length ? await Promise.all([
        supabase.from('submissions').select('trainee_id,task_id,status,points_awarded,awarded_points').in('trainee_id', ids),
        supabase.from('event_attendance').select('trainee_id,points_awarded').in('trainee_id', ids),
        supabase.from('session_attendance').select('trainee_id,session_id,points_awarded').in('trainee_id', ids),
        supabase.from('speech_scores').select('trainee_id,points_awarded').in('trainee_id', ids),
        supabase.from('tasks').select('id,deadline'),
        supabase.from('events').select('id,starts_at,type').in('type', ['learning_session', 'workshop_other']),
        supabase.from('points_ledger').select('trainee_id,points,reason').in('trainee_id', ids).like('reason', 'weekly_%_points:%'),
      ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];
      const counts = new Map();
      const getStats = (id) => {
        if (!counts.has(id)) counts.set(id, { submitted: 0, approved: 0, rejected: 0, total_points: 0, task_points: 0, event_points: 0, session_points: 0, speaking_topic_points: 0 });
        return counts.get(id);
      };
      (subs || []).forEach((s) => {
        const c = getStats(s.trainee_id);
        if (s.status === 'approved' || s.status === 'graded') {
          c.approved += 1;
        } else if (s.status === 'rejected') c.rejected += 1;
        else c.submitted += 1;
      });
      (eventScores || []).forEach((row) => { getStats(row.trainee_id).event_points += row.points_awarded || 0; });
      (sessionScores || []).forEach((row) => { getStats(row.trainee_id).session_points += row.points_awarded || 0; });
      (speechScores || []).forEach((row) => { getStats(row.trainee_id).speaking_topic_points += row.points_awarded || 0; });
      return res.status(200).json(
        (trainees || []).map((t) => {
          const stats = getStats(t.id);
          const adjusted = calculateTaskSessionPoints({ traineeId: t.id, submissions: subs || [], tasks: pointTasks || [], sessionScores: sessionScores || [], events: sessionEvents || [], weeklyScores: decodeWeeklyLedger(weeklyScores || []) });
          stats.task_points = adjusted.task_points;
          stats.session_points = adjusted.session_points;
          stats.total_points = stats.task_points + stats.event_points + stats.session_points + stats.speaking_topic_points;
          return { ...t, stats };
        })
      );
    }

    if (req.method === 'POST') {
      const body = req.body || {};

      if (action === 'weekly-points') {
        const weekStart = String(body.week_start || '');
        if (!isMondayDate(weekStart)) return res.status(400).json({ error: 'Choose a Monday as the week start.' });
        const entries = Array.isArray(body.entries) ? body.entries : [];
        if (!entries.length) return res.status(400).json({ error: 'No trainee weekly scores were provided.' });
        const traineeIds = entries.map((entry) => String(entry?.trainee_id || ''));
        if (traineeIds.some((id) => !id) || new Set(traineeIds).size !== traineeIds.length) return res.status(400).json({ error: 'Trainee rows must have unique trainee IDs.' });
        const prepared = entries.map((entry) => ({
          trainee_id: String(entry.trainee_id),
          task_points: Number(entry.task_points),
          session_points: Number(entry.session_points),
        }));
        if (prepared.some((entry) => !Number.isInteger(entry.task_points) || entry.task_points < 0 || entry.task_points > 10 || !Number.isInteger(entry.session_points) || entry.session_points < 0 || entry.session_points > 5)) return res.status(400).json({ error: 'Task points must be 0–10 and Session points 0–5.' });
        const { data: active, error: activeError } = await supabase.from('profiles').select('id').in('id', traineeIds).eq('role', 'trainee').eq('is_deleted', false).eq('is_hidden', false).eq('enrollment_status', 'active');
        if (activeError) throw activeError;
        if ((active || []).length !== traineeIds.length) return res.status(400).json({ error: 'All rows must belong to active trainees.' });
        const { error: deleteError } = await supabase.from('points_ledger').delete().in('trainee_id', traineeIds).like('reason', `weekly_%_points:${weekStart}`);
        if (deleteError) throw deleteError;
        const rows = prepared.flatMap((entry) => [
          { trainee_id: entry.trainee_id, source_type: 'weekly_task', points: entry.task_points, reason: `weekly_task_points:${weekStart}`, updated_at: new Date().toISOString() },
          { trainee_id: entry.trainee_id, source_type: 'weekly_session', points: entry.session_points, reason: `weekly_session_points:${weekStart}`, updated_at: new Date().toISOString() },
        ]);
        const { error } = await supabase.from('points_ledger').insert(rows);
        if (error) throw error;
        await logActivity({ actorId: admin.id, actorName: admin.full_name, action: 'weekly_points_saved', detail: `Updated Task/Session weekly scores for ${rows.length} trainees for week starting ${weekStart}` });
        return res.status(200).json({ saved: rows.length, week_start: weekStart });
      }

      if (action === 'task-grade') {
        const traineeId = String(body.traineeId || '');
        const taskId = Number(body.taskId);
        const points = Number(body.pointsAwarded);
        const isLate = Boolean(body.isLate);
        const gradeInput = String(body.grade || '').trim();
        const allowedGrades = ['A+', 'A', 'B', 'C', 'D', 'Pass'];
        if (!traineeId || !Number.isInteger(taskId) || !Number.isInteger(points) || points < 0 || points > 5) return res.status(400).json({ error: 'Choose a task and enter whole points from 0 to 5.' });
        if (gradeInput && !allowedGrades.includes(gradeInput)) return res.status(400).json({ error: 'Choose a valid grade.' });
        const [{ data: trainee }, { data: task }, { data: assignment }] = await Promise.all([
          supabase.from('profiles').select('id,full_name').eq('id', traineeId).eq('role', 'trainee').eq('is_deleted', false).eq('is_hidden', false).maybeSingle(),
          supabase.from('tasks').select('id,title,deadline').eq('id', taskId).eq('approval_status', 'approved').maybeSingle(),
          supabase.from('task_assignments').select('id').eq('task_id', taskId).eq('trainee_id', traineeId).maybeSingle(),
        ]);
        if (!trainee || !task || !assignment) return res.status(404).json({ error: 'The active trainee, approved task, or assignment could not be found.' });
        const { data: previous, error: previousError } = await supabase.from('submissions').select('id,is_historical').eq('task_id', taskId).eq('trainee_id', traineeId).order('submitted_at', { ascending: false }).limit(1).maybeSingle();
        if (previousError) throw previousError;
        const reviewedAt = new Date().toISOString();
        const values = {
          task_id: taskId,
          trainee_id: traineeId,
          status: 'approved',
          is_late: isLate,
          grade: gradeInput || null,
          points_awarded: points,
          awarded_points: points,
          points_is_custom: true,
          is_historical: Boolean(previous?.is_historical),
          submitted_at: reviewedAt,
          reviewed_at: reviewedAt,
          reviewed_by: admin.id,
        };
        const { data: saved, error: saveError } = previous
          ? await supabase.from('submissions').update(values).eq('id', previous.id).select('id').single()
          : await supabase.from('submissions').insert(values).select('id').single();
        if (saveError) throw saveError;
        await recomputeTaskPoints(taskId, traineeId);
        await logActivity({ actorId: admin.id, actorName: admin.full_name, action: 'submission_approved', detail: `Approved and graded "${task.title}" for ${trainee.full_name}: ${gradeInput || 'no grade'}, ${points} points${isLate ? ', late' : ''}` });
        return res.status(200).json({ ok: true, status: 'approved', is_late: isLate, grade: gradeInput || null, points_awarded: points, reviewed_at: reviewedAt });
      }

      if (action === 'past-tasks') {
        const traineeId = String(body.traineeId || '');
        const { data: trainee } = await supabase.from('profiles').select('id,full_name').eq('id', traineeId).eq('role', 'trainee').eq('is_deleted', false).eq('is_hidden', false).maybeSingle();
        if (!trainee) return res.status(404).json({ error: 'Trainee not found.' });
        const taskIds = [...new Set((Array.isArray(body.taskIds) ? body.taskIds : []).map(Number).filter(Number.isInteger))];
        const quickAdd = body.mode === 'quick';
        const title = String(body.title || '').trim();
        if (quickAdd && !title) return res.status(400).json({ error: 'Enter a task title.' });
        if (!quickAdd && taskIds.length === 0) return res.status(400).json({ error: 'Select at least one task.' });
        const completionDate = String(body.completionDate || new Date().toISOString().slice(0, 10));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(completionDate) || Number.isNaN(new Date(`${completionDate}T00:00:00Z`).getTime())) return res.status(400).json({ error: 'Enter a valid completion date.' });
        const submittedAt = new Date(`${completionDate}T12:00:00+05:00`).toISOString();
        const completionLabel = String(body.completionLabel || '').trim().slice(0, 80) || null;
        const points = Number(body.points ?? 0);
        if (!Number.isInteger(points) || points < 0 || points > 5) return res.status(400).json({ error: 'Points must be a whole number from 0 to 5.' });
        let tasksToRecord = [];
        if (quickAdd) {
          tasksToRecord = [{ id: null, title, description: String(body.description || '').trim() || null }];
        } else {
          const { data: existingTasks, error } = await supabase.from('tasks').select('id,title').in('id', taskIds).eq('approval_status', 'approved');
          if (error) throw error;
          if ((existingTasks || []).length !== taskIds.length) return res.status(400).json({ error: 'One or more selected tasks could not be found.' });
          tasksToRecord = existingTasks || [];
        }

        const recorded = [];
        const skipped = [];
        for (const task of tasksToRecord) {
          const { data: result, error } = await supabase.rpc('log_historical_task', {
            p_trainee_id: traineeId,
            p_admin_id: admin.id,
            p_task_id: task.id,
            p_title: task.id === null ? task.title : null,
            p_description: task.id === null ? task.description || null : null,
            p_submitted_at: submittedAt,
            p_historical_label: completionLabel,
            p_awarded_points: points,
          });
          if (error) throw error;
          if (result?.skipped) skipped.push(task.title);
          else recorded.push(result?.title || task.title);
        }
        await logActivity({ actorId: admin.id, actorName: admin.full_name, action: 'historical_tasks_logged', detail: `Recorded ${recorded.length} past task(s) for ${trainee.full_name}; skipped ${skipped.length} already-recorded task(s)` });
        return res.status(200).json({ recorded, skipped });
      }

      if (action === 'bulk') {
        const rows = Array.isArray(body.rows) ? body.rows : [];
        const created = [];
        const errors = [];
        const seen = new Set();
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i] || {};
          const fullName = String(row.name || '').trim();
          const realEmail = String(row.email || '').trim().toLowerCase();
          const username = normalizeUsername(row.username);
          const password = String(row.password || '').trim() || randomPassword(8);
          const label = `Row ${i + 2}`;
          if (!fullName) {
            errors.push({ row: label, name: fullName, reason: 'Name is missing' });
            continue;
          }
          if (!isValidEmail(realEmail)) {
            errors.push({ row: label, name: fullName, reason: `Invalid email "${row.email || ''}"` });
            continue;
          }
          if (!isValidUsername(username)) {
            errors.push({
              row: label,
              name: fullName,
              reason: `Invalid username "${row.username || ''}" (3-32 letters, numbers, . _ -)`,
            });
            continue;
          }
          if (seen.has(username)) {
            errors.push({ row: label, name: fullName, reason: `Duplicate username "${username}" in file` });
            continue;
          }
          if (password.length < 6) {
            errors.push({ row: label, name: fullName, reason: 'Password must be at least 6 characters' });
            continue;
          }
          if (await usernameTaken(username)) {
            errors.push({ row: label, name: fullName, reason: `Username "${username}" already exists` });
            continue;
          }
          seen.add(username);
          try {
            const trainee = await createTrainee({ fullName, realEmail, username, password, rollNumber: String(row.roll_number || '').trim(), batch: String(row.batch || row.section || '').trim(), department: String(row.department || '').trim() });
            created.push({ ...trainee, password });
          } catch (err) {
            errors.push({ row: label, name: fullName, reason: err.message });
          }
        }
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'bulk_create',
          detail: `Bulk create: ${created.length} trainee account(s) created, ${errors.length} row(s) rejected`,
        });
        return res.status(200).json({ created, errors });
      }

      const fullName = String(body.full_name || '').trim();
      const realEmail = String(body.real_email || '').trim().toLowerCase();
      const username = normalizeUsername(body.username);
      const password = String(body.password || '').trim() || randomPassword(8);

      if (!fullName) return res.status(400).json({ error: 'Trainee name is required.' });
      if (!isValidEmail(realEmail)) return res.status(400).json({ error: 'Please enter a valid email address.' });
      if (!isValidUsername(username)) {
        return res.status(400).json({
          error: 'Username must be 3-32 characters using letters, numbers, dot, dash or underscore.',
        });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      if (await usernameTaken(username)) {
        return res.status(400).json({ error: `Username "${username}" is already taken.` });
      }

      const trainee = await createTrainee({ fullName, realEmail, username, password, rollNumber: String(body.roll_number || '').trim(), batch: String(body.batch || body.section || '').trim(), department: String(body.department || '').trim() });
      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'trainee_created',
        detail: `Created trainee account ${username} (${fullName})`,
      });
      return res.status(201).json({ trainee: { ...trainee, password } });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const id = body.id;
      if (!id) return res.status(400).json({ error: 'Missing trainee id.' });
      if (body.enrollment_status !== undefined) {
        if (!['active', 'left', 'removed'].includes(body.enrollment_status)) return res.status(400).json({ error: 'Invalid trainee status.' });
        const { data: profile } = await supabase.from('profiles').select('id,role').eq('id', id).maybeSingle();
        if (!profile || profile.role !== 'trainee') return res.status(404).json({ error: 'Trainee not found.' });
        const { error } = await supabase.from('profiles').update({ enrollment_status: body.enrollment_status, updated_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
        return res.status(200).json({ ok: true });
      }
      const { data: existing } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
      if (!existing || existing.role !== 'trainee' || existing.is_deleted) {
        return res.status(404).json({ error: 'Trainee not found.' });
      }
      const fullName = String(body.full_name || existing.full_name).trim();
      const realEmail = String(body.real_email || existing.real_email).trim().toLowerCase();
      const username = body.username ? normalizeUsername(body.username) : existing.username;
      const password = String(body.password || '').trim();

      if (!fullName) return res.status(400).json({ error: 'Trainee name is required.' });
      if (!isValidEmail(realEmail)) return res.status(400).json({ error: 'Please enter a valid email address.' });
      if (!isValidUsername(username)) return res.status(400).json({ error: 'Invalid username.' });
      if (username !== existing.username && (await usernameTaken(username, id))) {
        return res.status(400).json({ error: `Username "${username}" is already taken.` });
      }
      if (password && password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      const authUpdates = {};
      if (username !== existing.username) authUpdates.email = authEmailFor(username);
      if (password) authUpdates.password = password;
      if (Object.keys(authUpdates).length > 0) {
        const { error } = await supabase.auth.admin.updateUserById(id, authUpdates);
        if (error) {
          if (/user not found/i.test(error.message || '')) {
            return res.status(409).json({
              error:
                'Supabase Auth could not find the linked login account, so no changes were saved. Check that Vercel’s SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL belong to the same Supabase project, then redeploy.',
            });
          }
          return res.status(400).json({ error: error.message });
        }
      }

      await supabase
        .from('profiles')
        .update({
          full_name: fullName,
          real_email: realEmail,
          roll_number: String(body.roll_number ?? existing.roll_number ?? '').trim(),
          batch: String(body.batch ?? existing.batch ?? body.section ?? existing.section ?? '').trim(),
          department: String(body.department ?? existing.department ?? '').trim(),
          username,
          auth_email: authEmailFor(username),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      if (password) {
        const { data: cred } = await supabase
          .from('credentials')
          .select('profile_id')
          .eq('profile_id', id)
          .maybeSingle();
        if (cred) {
          await supabase
            .from('credentials')
            .update({ encrypted_password: encryptSecret(password), updated_at: new Date().toISOString() })
            .eq('profile_id', id);
        } else {
          await supabase
            .from('credentials')
            .insert({ profile_id: id, encrypted_password: encryptSecret(password) });
        }
      }

      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'trainee_updated',
        detail: `Updated trainee account ${username} (${fullName})`,
      });
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id || req.query.id;
      if (!id) return res.status(400).json({ error: 'Missing trainee id.' });
      const { data: existing } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
      if (!existing || existing.role !== 'trainee') {
        return res.status(404).json({ error: 'Trainee not found.' });
      }
      // Remove the login account and the leaderboard entry, but keep the
      // historical submissions, grades, attendance and points for reports.
      await supabase.auth.admin.deleteUser(id).catch(() => {});
      await supabase.from('credentials').delete().eq('profile_id', id);
      const freed = `deleted_${String(id).slice(0, 8)}`;
      await supabase
        .from('profiles')
        .update({
          is_deleted: true,
          deleted_at: new Date().toISOString(),
          username: freed,
          auth_email: `${freed}@internship.local`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'trainee_deleted',
        detail: `Deleted trainee account ${existing.username} (${existing.full_name}); history kept for reports`,
      });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('trainees error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
