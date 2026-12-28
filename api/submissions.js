// Submissions, uploads, and the Admin Officer's review decisions.
import supabase from './db-client.js';
import {
  BUCKET_SUBMISSIONS,
  applyCors,
  formatPkt,
  handleOptions,
} from '../server/lib/util.js';
import { getActor, logActivity, requireAdmin } from '../server/lib/auth.js';
import { createSubmissionUploadTarget } from '../server/lib/upload.js';
import { recomputeTaskPoints } from '../server/lib/points.js';
import { notifyAdmin } from '../server/lib/email.js';
import { isDriveReady } from '../server/lib/drive.js';

const appUrl = () => process.env.APP_URL || process.env.VITE_APP_URL || '';

async function hydrateForAdmin(submissions) {
  if (!submissions || submissions.length === 0) return [];
  const ids = submissions.map((s) => s.id);
  const taskIds = [...new Set(submissions.map((s) => s.task_id))];
  const traineeIds = [...new Set(submissions.map((s) => s.trainee_id))];
  const [{ data: files }, { data: tasks }, { data: profiles }] = await Promise.all([
    supabase.from('submission_files').select('*').in('submission_id', ids).order('id'),
    supabase.from('tasks').select('id,title,deadline').in('id', taskIds),
    supabase.from('profiles').select('id,full_name,username').in('id', traineeIds).eq('is_hidden', false),
  ]);
  const signed = await Promise.all((files || []).map(async (f) => {
    let url = null;
    if (f.provider === 'supabase' && f.storage_path) {
      const { data } = await supabase.storage
        .from(BUCKET_SUBMISSIONS)
        .createSignedUrl(f.storage_path, 3600);
      url = data?.signedUrl || null;
    }
    return { ...f, url };
  }));
  return submissions.map(({ grade: _grade, ...s }) => ({
    ...s,
    files: signed.filter((f) => f.submission_id === s.id),
    task: (tasks || []).find((t) => t.id === s.task_id) || null,
    trainee: (profiles || []).find((p) => p.id === s.trainee_id) || null,
  }));
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    const isAdmin = actor.role === 'admin';
    const action = req.query.action;

    // ------------------------------------------------------------- GET
    if (req.method === 'GET') {
      if (action === 'file-url') {
        // Preview/download link for a submitted file. Trainees may only
        // open their own files; the Admin Officer may open any.
        const fileId = Number(req.query.fileId);
        const { data: file } = await supabase.from('submission_files').select('*').eq('id', fileId).maybeSingle();
        if (!file) return res.status(404).json({ error: 'Submission file not found.' });
        const { data: owner } = await supabase.from('submissions').select('id,trainee_id').eq('id', file.submission_id).maybeSingle();
        if (!owner) return res.status(404).json({ error: 'Submission not found.' });
        if (!isAdmin && owner.trainee_id !== actor.id) return res.status(403).json({ error: 'This file is not yours.' });
        if (file.provider === 'drive') {
          return res.status(200).json({ url: null, file_name: file.file_name, mime_type: file.mime_type, size_bytes: file.size_bytes, provider: 'drive', drive_file_id: file.drive_file_id || null });
        }
        if (!file.storage_path) return res.status(404).json({ error: 'This file cannot be opened.' });
        const { data, error } = await supabase.storage.from(BUCKET_SUBMISSIONS).createSignedUrl(file.storage_path, 3600);
        if (error) throw error;
        return res.status(200).json({ url: data.signedUrl, file_name: file.file_name, mime_type: file.mime_type, size_bytes: file.size_bytes, provider: 'supabase', drive_file_id: null });
      }

      if (!isAdmin) {
        // Trainees only ever see their own submissions, and only file names +
        // upload times — never a link that could re-open an uploaded file.
        const taskId = Number(req.query.taskId);
        let query = supabase
          .from('submissions')
          .select('id,task_id,is_late,status,submitted_at,reviewed_at')
          .eq('trainee_id', actor.id)
          .order('submitted_at', { ascending: false });
        if (taskId) query = query.eq('task_id', taskId);
        const { data: subs } = await query;
        return res.status(200).json({
          submissions: (subs || []).map((s) => ({ ...s, files: [] })),
        });
      }

      if (action === 'pending') {
        const { data: subs } = await supabase
          .from('submissions')
          .select('*')
          .eq('status', 'submitted')
          .order('submitted_at', { ascending: false });
        return res.status(200).json({ submissions: await hydrateForAdmin(subs || []) });
      }

      if (req.query.id) {
        const { data: sub } = await supabase
          .from('submissions')
          .select('*')
          .eq('id', Number(req.query.id))
          .maybeSingle();
        if (!sub) return res.status(404).json({ error: 'Submission not found.' });
        const [hydrated] = await hydrateForAdmin([sub]);
        const { data: siblings } = await supabase
          .from('submissions')
          .select('*')
          .eq('task_id', sub.task_id)
          .eq('trainee_id', sub.trainee_id)
          .order('submitted_at', { ascending: false });
        const other = (siblings || []).filter((s) => s.id !== sub.id);
        return res.status(200).json({
          submission: hydrated,
          history: await hydrateForAdmin(other),
        });
      }

      const taskId = Number(req.query.taskId);
      let query = supabase.from('submissions').select('*').order('submitted_at', { ascending: false });
      if (taskId) query = query.eq('task_id', taskId);
      const { data: subs } = await query;
      return res.status(200).json({ submissions: await hydrateForAdmin(subs || []) });
    }

    // ------------------------------------------------------------ POST
    if (req.method === 'POST') {
      const body = req.body || {};

      if (action === 'upload-target') {
        if (isAdmin) return res.status(403).json({ error: 'Trainees submit work, not the Admin Officer.' });
        const taskId = Number(body.taskId);
        const { data: task } = await supabase.from('tasks').select('*').eq('id', taskId).maybeSingle();
        if (!task) return res.status(404).json({ error: 'Task not found.' });
        // A previously rejected submission does not block a fresh attempt.
        const { data: existing } = await supabase.from('submissions').select('id').eq('task_id', taskId).eq('trainee_id', actor.id).in('status', ['submitted', 'approved']).limit(1);
        if (existing?.length) return res.status(403).json({ error: 'This assignment has already been submitted and is locked.' });
        const { data: assignment } = await supabase
          .from('task_assignments')
          .select('id')
          .eq('task_id', taskId)
          .eq('trainee_id', actor.id)
          .maybeSingle();
        if (!assignment) return res.status(403).json({ error: 'This task is not assigned to you.' });
        if (Number(body.size || 0) <= 0) {
          return res.status(400).json({ error: 'This file looks empty. Please pick another file.' });
        }
        const target = await createSubmissionUploadTarget({
          task,
          trainee: actor,
          fileName: body.fileName,
          mimeType: body.mimeType,
          size: body.size,
        });
        return res.status(200).json({ ...target, driveReady: await isDriveReady() });
      }

      if (action === 'feedback') {
        // Add/edit the comment on an already-reviewed submission without
        // touching its status, points, or late flag.
        const admin = await requireAdmin(req, res);
        if (!admin) return;
        const submissionId = Number(body.submissionId);
        const feedback = String(body.feedback || '').trim().slice(0, 5000);

        const { data: sub } = await supabase
          .from('submissions')
          .select('id,task_id,trainee_id,status')
          .eq('id', submissionId)
          .maybeSingle();
        if (!sub) return res.status(404).json({ error: 'Submission not found.' });

        const { data: updated, error } = await supabase
          .from('submissions')
          .update({ feedback })
          .eq('id', submissionId)
          .select()
          .single();
        if (error) throw error;

        const { data: task } = await supabase.from('tasks').select('title').eq('id', sub.task_id).maybeSingle();
        const { data: trainee } = await supabase.from('profiles').select('full_name').eq('id', sub.trainee_id).maybeSingle();
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'submission_feedback',
          detail: `${feedback ? 'Added/updated comment' : 'Cleared comment'} on the ${sub.status} submission of ${trainee?.full_name || 'a trainee'} for "${task?.title || ''}"`,
        });

        return res.status(200).json({ submission: updated });
      }

      if (action === 'review') {
        const admin = await requireAdmin(req, res);
        if (!admin) return;
        const submissionId = Number(body.submissionId);
        const decision = body.decision === 'approved' ? 'approved' : 'rejected';
        const feedback = String(body.feedback || '').trim();
        const pointsAwarded = decision === 'approved' ? Number(body.pointsAwarded ?? 0) : null;
        const isLate = decision === 'approved' ? Boolean(body.isLate) : false;

        if (decision === 'approved' && (!Number.isInteger(pointsAwarded) || pointsAwarded < 0 || pointsAwarded > 1000)) return res.status(400).json({ error: 'Points assigned must be a whole number from 0 to 1000.' });
        if (decision === 'rejected' && !feedback) {
          return res.status(400).json({ error: 'Please write feedback so the trainee knows what to improve.' });
        }

        const { data: sub } = await supabase
          .from('submissions')
          .select('*')
          .eq('id', submissionId)
          .maybeSingle();
        if (!sub) return res.status(404).json({ error: 'Submission not found.' });

        const reviewedAt = new Date().toISOString();
        const { data: updated, error } = await supabase
          .from('submissions')
          .update({
            status: decision,
            grade: null,
            is_late: decision === 'approved' ? isLate : sub.is_late,
            ...(decision === 'approved' ? { points_awarded: pointsAwarded, awarded_points: pointsAwarded, points_is_custom: true } : { points_is_custom: false }),
            feedback,
            reviewed_at: reviewedAt,
            reviewed_by: admin.id,
          })
          .eq('id', submissionId)
          .select()
          .single();
        if (error) throw error;

        await recomputeTaskPoints(sub.task_id, sub.trainee_id);

        const { data: task } = await supabase
          .from('tasks')
          .select('*')
          .eq('id', sub.task_id)
          .maybeSingle();
        const { data: trainee } = await supabase
          .from('profiles')
          .select('id,full_name,real_email')
          .eq('id', sub.trainee_id)
          .maybeSingle();

        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: decision === 'approved' ? 'submission_approved' : 'submission_rejected',
          detail: `${decision === 'approved' ? `Approved and awarded ${pointsAwarded} points` : 'Rejected'} the submission of ${
            trainee?.full_name || 'a trainee'
          } for "${task?.title || ''}"`,
        });

        return res.status(200).json({ submission: updated });
      }

      // Create a submission (trainee only)
      if (isAdmin) return res.status(403).json({ error: 'Only trainees can submit work.' });
      const taskId = Number(body.taskId);
      const files = Array.isArray(body.files) ? body.files : [];
      const note = String(body.note || '').trim().slice(0, 2000);
      if (files.length === 0) return res.status(400).json({ error: 'Please attach at least one file.' });

      const { data: task } = await supabase.from('tasks').select('*').eq('id', taskId).maybeSingle();
      if (!task) return res.status(404).json({ error: 'Task not found.' });
      if (task.approval_status !== 'approved') return res.status(403).json({ error: 'This task is not published yet.' });
      // A previously rejected submission does not block a fresh attempt.
      const { data: existing } = await supabase.from('submissions').select('id').eq('task_id', taskId).eq('trainee_id', actor.id).in('status', ['submitted', 'approved']).limit(1);
      if (existing?.length) return res.status(403).json({ error: 'This assignment has already been submitted and is locked.' });
      const { data: assignment } = await supabase
        .from('task_assignments')
        .select('id')
        .eq('task_id', taskId)
        .eq('trainee_id', actor.id)
        .maybeSingle();
      if (!assignment) return res.status(403).json({ error: 'This task is not assigned to you.' });

      const submittedAt = new Date().toISOString();
      const isLate = new Date(submittedAt).getTime() > new Date(task.deadline).getTime();

      const { data: submission, error } = await supabase
        .from('submissions')
        .insert({
          task_id: taskId,
          trainee_id: actor.id,
          note,
          is_late: isLate,
          status: 'submitted',
          submitted_at: submittedAt,
        })
        .select()
        .single();
      if (error) throw error;

      await supabase.from('submission_files').insert(
        files.map((f) => ({
          submission_id: submission.id,
          file_name: f.fileName || f.file_name || 'file',
          mime_type: f.mimeType || f.mime_type || 'application/octet-stream',
          size_bytes: Number(f.size || 0),
          provider: f.provider === 'drive' ? 'drive' : 'supabase',
          storage_path: f.path || f.storage_path || null,
          drive_file_id: f.driveFileId || f.drive_file_id || null,
          drive_folder_id: f.folderId || f.drive_folder_id || null,
          uploaded_at: new Date().toISOString(),
        }))
      );

      await logActivity({
        actorId: actor.id,
        actorName: actor.full_name,
        action: 'submission',
        detail: `Submitted ${files.length} file(s) for "${task.title}"${isLate ? ' (late)' : ''}`,
      });

      const settings = await supabase.from('settings').select('key,value');
      const adminEmail =
        (settings.data || []).find((r) => r.key === 'admin_email')?.value ||
        process.env.ADMIN_OFFICER_EMAIL;
      if (adminEmail) {
        await notifyAdmin({
          subject: `New submission: ${actor.full_name} — ${task.title}`,
          dedupeKey: `newsub:${submission.id}`,
          category: 'admin_new_submission',
          html: `<p><strong>${actor.full_name}</strong> submitted work for <strong>${task.title}</strong>.</p>
            <p>Time: <strong>${formatPkt(submittedAt)}</strong> (Asia/Karachi)</p>
            ${isLate ? '<p style="color:#b45309"><strong>Late submission</strong></p>' : ''}
            <p>Files: ${files.map((f) => f.fileName || f.file_name).join(', ')}</p>
            <p><a href="${appUrl()}/admin/review/${submission.id}" style="background:#0d9488;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;display:inline-block;font-weight:600">Review this submission</a></p>`,
        });
      }

      return res.status(201).json({ submission });
    }

    // ---------------------------------------------------------- DELETE
    if (req.method === 'DELETE') {
      const id = Number(req.body?.id || req.query.id);
      const { data: sub } = await supabase.from('submissions').select('*').eq('id', id).maybeSingle();
      if (!sub) return res.status(404).json({ error: 'Submission not found.' });
      if (!isAdmin && sub.trainee_id !== actor.id) {
        return res.status(403).json({ error: 'You can only delete your own submission.' });
      }
      if (!isAdmin) {
        return res.status(400).json({
          error: 'Submitted assignments are locked and cannot be deleted.',
        });
      }

      const { data: files } = await supabase
        .from('submission_files')
        .select('*')
        .eq('submission_id', id);
      const paths = (files || [])
        .filter((f) => f.provider === 'supabase' && f.storage_path)
        .map((f) => f.storage_path);
      if (paths.length > 0) {
        await supabase.storage.from(BUCKET_SUBMISSIONS).remove(paths);
      }
      await supabase.from('submission_files').delete().eq('submission_id', id);
      await supabase.from('submissions').delete().eq('id', id);
      await recomputeTaskPoints(sub.task_id, sub.trainee_id);

      await logActivity({
        actorId: actor.id,
        actorName: actor.full_name,
        action: 'submission_deleted',
        detail: `Deleted submission #${id}`,
      });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('submissions error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}


