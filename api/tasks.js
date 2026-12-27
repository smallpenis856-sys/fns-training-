// Weekly tasks: create, edit, assign, delete — plus task file access.
import supabase from './db-client.js';
import {
  BUCKET_TASKS,
  applyCors,
  deadlineFromDate,
  formatPkt,
  handleOptions,
  pktDateString,
} from '../server/lib/util.js';
import { getActor, logActivity, requireAdmin } from '../server/lib/auth.js';
import { createTaskUploadTarget } from '../server/lib/upload.js';
import { skipPastReminders } from '../server/lib/reminders.js';
import { recomputeTaskPoints, syncWeeklyTaskMarks } from '../server/lib/points.js';
import { approvalFields, resetApprovalFields, sendPublishedContentEmails } from '../server/lib/approval.js';

const appUrl = () => process.env.APP_URL || process.env.VITE_APP_URL || '';

async function activeTrainees() {
  const { data } = await supabase
    .from('profiles')
    .select('id,full_name,real_email')
    .eq('role', 'trainee')
    .eq('is_deleted', false)
    .eq('enrollment_status', 'active')
    .eq('is_hidden', false);
  return data || [];
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    const action = req.query.action;
    const isAdmin = actor.role === 'admin';

    // ------------------------------------------------------------ GET
    if (req.method === 'GET') {
      if (action === 'file-url') {
        const fileId = Number(req.query.fileId);
        const { data: file } = await supabase
          .from('task_files')
          .select('*')
          .eq('id', fileId)
          .maybeSingle();
        if (!file) return res.status(404).json({ error: 'File not found.' });
        if (!isAdmin) {
          const { data: visibleTask } = await supabase.from('tasks').select('approval_status').eq('id', file.task_id).maybeSingle();
          if (visibleTask?.approval_status !== 'approved') return res.status(403).json({ error: 'This task is not published yet.' });
          const { data: assignment } = await supabase
            .from('task_assignments')
            .select('id')
            .eq('task_id', file.task_id)
            .eq('trainee_id', actor.id)
            .maybeSingle();
          if (!assignment) return res.status(403).json({ error: 'This task is not assigned to you.' });
          // Rejected submissions unlock the task files again for a retry.
          const { data: submitted } = await supabase.from('submissions').select('id').eq('task_id', file.task_id).eq('trainee_id', actor.id).in('status', ['submitted', 'approved']).limit(1);
          if (submitted?.length) return res.status(403).json({ error: 'Submitted assignments are locked.' });
        }
        const { data, error } = await supabase.storage
          .from(BUCKET_TASKS)
          .createSignedUrl(file.storage_path, 3600);
        if (error) throw error;
        if (!isAdmin) {
          await logActivity({
            actorId: actor.id,
            actorName: actor.full_name,
            action: 'file_download',
            detail: `Opened task file "${file.file_name}"`,
          });
        }
        return res.status(200).json({ url: data.signedUrl, file_name: file.file_name, mime_type: file.mime_type });
      }

      if (action === 'status') {
        if (!isAdmin) return res.status(403).json({ error: 'Admin Officer only.' });
        const taskId = Number(req.query.taskId);
        const { data: task } = await supabase.from('tasks').select('*').eq('id', taskId).maybeSingle();
        if (!task) return res.status(404).json({ error: 'Task not found.' });
        const { data: assignments } = await supabase
          .from('task_assignments')
          .select('trainee_id')
          .eq('task_id', taskId);
        const ids = (assignments || []).map((a) => a.trainee_id);
        const { data: profiles } = ids.length
          ? await supabase
              .from('profiles')
              .select('id,full_name,username,is_deleted,is_hidden')
              .in('id', ids)
          : { data: [] };
        const { data: subs } = await supabase
          .from('submissions')
          .select('*')
          .eq('task_id', taskId)
          .order('submitted_at', { ascending: false });
        const { data: taskLedger } = await supabase.from('points_ledger').select('trainee_id,points').eq('task_id', taskId).eq('source_type', 'task');
        const now = Date.now();
        const overdue = new Date(task.deadline).getTime() < now;
        const rows = (profiles || [])
          .filter((p) => !p.is_deleted && !p.is_hidden)
          .map((p) => {
            const mine = (subs || []).filter((s) => s.trainee_id === p.id);
            const latest = mine[0] || null;
            let status = 'pending';
            if (mine.some((s) => s.status === 'approved')) status = 'approved';
            else if (mine.some((s) => s.status === 'submitted')) status = 'submitted';
            else if (mine.some((s) => s.status === 'rejected')) status = 'rejected';
            const isLate = mine.some((s) => s.is_late);
            return {
              trainee_id: p.id,
              full_name: p.full_name,
              username: p.username,
              status,
              is_late: isLate,
              overdue: overdue && mine.length === 0,
              submissions: mine.length,
              last_submitted_at: latest?.submitted_at || null,
              points_awarded: (taskLedger || []).filter((row) => row.trainee_id === p.id).reduce((sum, row) => sum + (row.points || 0), 0) || (mine.length ? 0 : null),
              latest_submission_id: latest?.id || null,
            };
          })
          .sort((a, b) => a.full_name.localeCompare(b.full_name));
        return res.status(200).json({ task, rows });
      }

      // List tasks
      let taskIds = null;
      if (!isAdmin) {
        const { data: assignments } = await supabase
          .from('task_assignments')
          .select('task_id')
          .eq('trainee_id', actor.id);
        taskIds = (assignments || []).map((a) => a.task_id);
        if (taskIds.length === 0) return res.status(200).json({ tasks: [] });
      }

      let query = supabase.from('tasks').select('*').order('deadline', { ascending: true });
      if (taskIds) query = query.in('id', taskIds).eq('approval_status', 'approved');
      const { data: tasks, error } = await query;
      if (error) throw error;
      const ids = (tasks || []).map((t) => t.id);
      const [{ data: files }, { data: assignments }, { data: submissions }] = await Promise.all([
        ids.length
          ? supabase.from('task_files').select('*').in('task_id', ids).order('id')
          : Promise.resolve({ data: [] }),
        ids.length
          ? supabase.from('task_assignments').select('task_id,trainee_id').in('task_id', ids)
          : Promise.resolve({ data: [] }),
        ids.length
          ? supabase
              .from('submissions')
              .select('id,task_id,trainee_id,status,is_late,submitted_at,reviewed_at,is_historical,historical_label,awarded_points,points_awarded,points_is_custom')
              .in('task_id', ids)
          : Promise.resolve({ data: [] }),
      ]);

      const groupByTask = (rows) => {
        const map = new Map();
        (rows || []).forEach((row) => {
          if (!map.has(row.task_id)) map.set(row.task_id, []);
          map.get(row.task_id).push(row);
        });
        return map;
      };
      const filesByTask = groupByTask(files);
      const assignmentsByTask = groupByTask(assignments);
      const subsByTask = groupByTask(submissions);

      const enriched = (tasks || []).map((t) => {
        const tFiles = filesByTask.get(t.id) || [];
        const tAssignments = assignmentsByTask.get(t.id) || [];
        const tSubs = subsByTask.get(t.id) || [];
        // Locked only while awaiting review or approved; rejected unlocks.
        const locked = !isAdmin && tSubs.some((s) => s.trainee_id === actor.id && (s.status === 'submitted' || s.status === 'approved'));
        const historicalSubmission = tSubs.find((s) => s.trainee_id === actor.id && s.is_historical);
        return {
          ...t,
          title: locked && !historicalSubmission ? 'Submitted Assignment' : t.title,
          description: locked && !historicalSubmission ? null : t.description,
          files: locked ? [] : tFiles,
          assigned_count: tAssignments.length,
          assigned_ids: isAdmin ? tAssignments.map((a) => a.trainee_id) : undefined,
          submission_count: tSubs.length,
          pending_review_count: tSubs.filter((s) => s.status === 'submitted').length,
          approved_count: tSubs.filter((s) => s.status === 'approved').length,
        };
      });

      return res.status(200).json({ tasks: enriched });
    }

    // ------------------------------------------------------------ POST
    if (req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const body = req.body || {};

      if (action === 'upload-target') {
        const target = await createTaskUploadTarget({
          taskId: body.taskId,
          fileName: body.fileName,
          mimeType: body.mimeType,
          size: body.size,
        });
        return res.status(200).json(target);
      }

      const title = String(body.title || '').trim();
      const description = String(body.description || '').trim();
      const deadlineDate = String(body.deadlineDate || '').trim();
      const files = Array.isArray(body.files) ? body.files : [];
      if (!title) return res.status(400).json({ error: 'Task title is required.' });
      if (!description) return res.status(400).json({ error: 'Task description is required.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deadlineDate)) {
        return res.status(400).json({ error: 'Please choose a deadline date.' });
      }
      if (files.length === 0) {
        return res.status(400).json({ error: 'Please attach at least one file (the main PDF form).' });
      }

      const markAlreadySubmitted = Boolean(body.markAlreadySubmitted);
      const defaultPoints = Number(body.defaultPoints ?? 0);
      const pointsAwarded = Number(body.pointsAwarded ?? defaultPoints);
      const isLate = Boolean(body.isLate);
      if (!Number.isInteger(defaultPoints) || defaultPoints < 0 || defaultPoints > 1000) return res.status(400).json({ error: 'Default points must be a whole number from 0 to 1000.' });
      if (markAlreadySubmitted && (!Number.isInteger(pointsAwarded) || pointsAwarded < 0 || pointsAwarded > 1000)) return res.status(400).json({ error: 'Points assigned must be a whole number from 0 to 1000.' });
      if (markAlreadySubmitted && body.assignTo === 'individual' && (!Array.isArray(body.traineeIds) || body.traineeIds.length === 0)) return res.status(400).json({ error: 'Please select at least one trainee.' });

      const deadline = deadlineFromDate(deadlineDate);
      const { data: task, error } = await supabase
        .from('tasks')
        .insert({
          title,
          description,
          deadline,
          default_points: defaultPoints,
          send_email_on_publish: markAlreadySubmitted ? false : Boolean(body.sendEmailOnPublish),
          email_sent_at: null,
          ...(markAlreadySubmitted ? { created_by: admin.id, approval_status: 'approved' } : await approvalFields(admin.id)),
        })
        .select()
        .single();
      if (error) throw error;

      await supabase.from('task_files').insert(
        files.map((f, index) => ({
          task_id: task.id,
          file_name: f.file_name,
          storage_path: f.path,
          mime_type: f.mime_type || 'application/octet-stream',
          size_bytes: Number(f.size || 0),
          is_main: index === 0,
        }))
      );

      const eligibleTrainees = await activeTrainees();
      let traineeIds = [];
      if (body.assignTo === 'individual') {
        const requested = [...new Set((body.traineeIds || []).filter(Boolean))];
        const eligibleIds = new Set(eligibleTrainees.map((trainee) => trainee.id));
        if (requested.some((id) => !eligibleIds.has(id))) return res.status(400).json({ error: 'Only active trainees can be assigned new tasks.' });
        traineeIds = requested;
      } else {
        traineeIds = eligibleTrainees.map((t) => t.id);
      }
      if (traineeIds.length === 0) {
        return res.status(400).json({ error: 'Please select at least one trainee.' });
      }
      const { error: assignmentError } = await supabase.from('task_assignments').insert(
        traineeIds.map((id) => ({ task_id: task.id, trainee_id: id }))
      );
      if (assignmentError) throw assignmentError;

      if (markAlreadySubmitted) {
        const reviewedAt = new Date().toISOString();
        const submissionRows = traineeIds.map((traineeId) => ({
          task_id: task.id,
          trainee_id: traineeId,
          status: 'approved',
          is_late: isLate,
          points_awarded: pointsAwarded,
          awarded_points: pointsAwarded,
          points_is_custom: true,
          is_historical: false,
          submitted_at: reviewedAt,
          reviewed_at: reviewedAt,
          reviewed_by: admin.id,
        }));
        const { data: insertedSubmissions, error: submissionError } = await supabase.from('submissions').insert(submissionRows).select('id,trainee_id');
        if (submissionError) throw submissionError;
        const { error: ledgerError } = await supabase.from('points_ledger').insert((insertedSubmissions || []).map((submission) => ({
          trainee_id: submission.trainee_id,
          source_type: 'task',
          task_id: task.id,
          submission_id: submission.id,
          points: pointsAwarded,
          reason: `Admin assigned ${pointsAwarded} task points${isLate ? ' · late submission' : ''}`,
          updated_at: reviewedAt,
        })));
        if (ledgerError) throw ledgerError;
        for (const submission of insertedSubmissions || []) {
          await syncWeeklyTaskMarks(submission.trainee_id, task);
        }
      }

      const approvalRequired = task.approval_status === 'pending_approval';
      if (!markAlreadySubmitted && !approvalRequired && task.send_email_on_publish) await sendPublishedContentEmails('task', task);

      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'task_created',
        detail: `Created task "${title}" for ${traineeIds.length} trainee(s), deadline ${formatPkt(deadline)}${markAlreadySubmitted ? `; immediately approved, ${isLate ? 'late' : 'on time'}, ${pointsAwarded} points each` : ''}`,
      });

      return res.status(201).json({ task, approvalRequired, message: markAlreadySubmitted ? 'Created and marked as submitted and approved.' : approvalRequired ? 'Submitted for Admin Officer approval (0/2 approved).' : 'Created and published immediately.' });
    }

    // ------------------------------------------------------------ PUT
    if (req.method === 'PUT') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const body = req.body || {};
      const id = Number(body.id);
      if (!id) return res.status(400).json({ error: 'Missing task id.' });
      const { data: existing } = await supabase.from('tasks').select('*').eq('id', id).maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Task not found.' });

      const title = String(body.title ?? existing.title).trim();
      const description = String(body.description ?? existing.description ?? '').trim();
      const deadlineDate = body.deadlineDate ? String(body.deadlineDate) : pktDateString(new Date(existing.deadline));
      if (!title) return res.status(400).json({ error: 'Task title is required.' });
      if (!description) return res.status(400).json({ error: 'Task description is required.' });
      const deadline = deadlineFromDate(deadlineDate);
      const deadlineChanged = new Date(deadline).getTime() !== new Date(existing.deadline).getTime();

      await supabase
        .from('tasks')
        .update({ title, description, deadline, send_email_on_publish: Boolean(existing.send_email_on_publish), email_sent_at: existing.email_sent_at || null, updated_at: new Date().toISOString(), ...await approvalFields(admin.id, { forceApproval: true }) })
        .eq('id', id);

      if (Array.isArray(body.addFiles) && body.addFiles.length > 0) {
        await supabase.from('task_files').insert(
          body.addFiles.map((f) => ({
            task_id: id,
            file_name: f.file_name,
            storage_path: f.path,
            mime_type: f.mime_type || 'application/octet-stream',
            size_bytes: Number(f.size || 0),
            is_main: false,
          }))
        );
      }
      if (Array.isArray(body.removeFileIds) && body.removeFileIds.length > 0) {
        const { data: remaining } = await supabase
          .from('task_files')
          .select('id')
          .eq('task_id', id);
        if ((remaining || []).length - body.removeFileIds.length < 1) {
          return res.status(400).json({ error: 'A task must keep at least one file.' });
        }
        await supabase.from('task_files').delete().in('id', body.removeFileIds);
      }

      if (Array.isArray(body.addTraineeIds) && body.addTraineeIds.length > 0) {
        const { data: current } = await supabase
          .from('task_assignments')
          .select('trainee_id')
          .eq('task_id', id);
        const have = new Set((current || []).map((a) => a.trainee_id));
        const eligibleIds = new Set((await activeTrainees()).map((trainee) => trainee.id));
        const fresh = body.addTraineeIds.filter((t) => !have.has(t) && eligibleIds.has(t));
        if (fresh.length > 0) {
          await supabase
            .from('task_assignments')
            .insert(fresh.map((t) => ({ task_id: id, trainee_id: t })));
        }
      }

      if (deadlineChanged) {
        await skipPastReminders(id, deadline);
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'deadline_changed',
          detail: `Deadline of "${title}" moved to ${formatPkt(deadline)}`,
        });
      }

      return res.status(200).json({ ok: true });
    }

    // ------------------------------------------------------------ DELETE
    if (req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const id = Number(req.body?.id || req.query.id);
      const { data: existing } = await supabase.from('tasks').select('*').eq('id', id).maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Task not found.' });

      const { data: subs } = await supabase.from('submissions').select('id').eq('task_id', id);
      const subIds = (subs || []).map((s) => s.id);
      if (subIds.length > 0) {
        await supabase.from('submission_files').delete().in('submission_id', subIds);
      }
      await supabase.from('submissions').delete().eq('task_id', id);
      await supabase.from('points_ledger').delete().eq('source_type', 'task').eq('task_id', id);
      await supabase.from('task_assignments').delete().eq('task_id', id);
      await supabase.from('task_files').delete().eq('task_id', id);
      await supabase.from('tasks').delete().eq('id', id);

      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'task_deleted',
        detail: `Deleted task "${existing.title}" with ${subIds.length} submission(s) and recalculated points`,
      });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('tasks error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}

// Recompute helper kept for future bulk operations.
export { recomputeTaskPoints };
