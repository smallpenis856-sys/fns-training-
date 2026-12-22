// Admin Officer tools: settings, storage, email outbox and reset.
import supabase from './db-client.js';
import {
  BUCKET_SUBMISSIONS,
  BUCKET_TASKS,
  applyCors,
  handleOptions,
} from '../server/lib/util.js';
import { logActivity, requireAdmin } from '../server/lib/auth.js';
import { getSettings, setSetting } from '../server/lib/settings.js';
import { approvalWorkflowEnabled } from '../server/lib/approval.js';
import { runReminderSweep } from '../server/lib/reminders.js';
import { retryEmail, sendQueuedEmails, sendTestEmail, sendTestEmails, smtpConfigured } from '../server/lib/email.js';
import { driveStatus } from '../server/lib/drive.js';

const ROW_BYTES_ESTIMATE = 600;

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const section = req.query.section;
    const action = req.query.action;

    // pg_cron can trigger the automatic reminder sweep without a browser
    // session by sending the shared secret.
    if (
      req.method === 'POST' &&
      action === 'email-sweep' &&
      process.env.CRON_SECRET &&
      req.headers['x-cron-secret'] === process.env.CRON_SECRET
    ) {
      const result = await runReminderSweep({});
      return res.status(200).json(result);
    }

    const admin = await requireAdmin(req, res);
    if (!admin) return;

    if (req.method === 'GET') {
      if (section === 'settings') {
        const settings = await getSettings();
        return res.status(200).json({
          settings: {
            program_name: settings.program_name,
            batch_name: settings.batch_name,
            admin_email: settings.admin_email,
            admin_whatsapp: settings.admin_whatsapp,
            admin_name: settings.admin_name,
            require_admin_officer_approval: await approvalWorkflowEnabled(),
            emails_enabled: settings.emails_enabled !== 'false',
          },
          smtpConfigured: smtpConfigured(),
          reminderHour: Number(process.env.REMINDER_HOUR_PKT || 9),
          drive: await driveStatus(),
        });
      }

      if (section === 'emails') {
        const { data } = await supabase
          .from('email_log')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200);
        return res.status(200).json({ emails: data || [], smtpConfigured: smtpConfigured() });
      }

      if (section === 'storage') {
        const [{ data: taskFiles }, { data: subFiles }, { data: tasks }, { data: profiles }] =
          await Promise.all([
            supabase.from('task_files').select('*'),
            supabase.from('submission_files').select('*'),
            supabase.from('tasks').select('id,title'),
            supabase.from('profiles').select('id,full_name,is_deleted').eq('is_hidden', false),
          ]);
        const submissionIds = [...new Set((subFiles || []).map((f) => f.submission_id))];
        const { data: subs } = submissionIds.length
          ? await supabase.from('submissions').select('id,task_id,trainee_id').in('id', submissionIds)
          : { data: [] };
        const subById = new Map((subs || []).map((s) => [s.id, s]));
        const taskBytes = (taskFiles || []).reduce((s, f) => s + Number(f.size_bytes || 0), 0);
        const submissionBytes = (subFiles || []).reduce((s, f) => s + Number(f.size_bytes || 0), 0);

        const byTask = new Map();
        const byTrainee = new Map();
        (subFiles || []).forEach((f) => {
          const sub = subById.get(f.submission_id);
          if (!sub) return;
          byTask.set(sub.task_id, (byTask.get(sub.task_id) || 0) + Number(f.size_bytes || 0));
          byTrainee.set(
            sub.trainee_id,
            (byTrainee.get(sub.trainee_id) || 0) + Number(f.size_bytes || 0)
          );
        });

        const counts = {};
        for (const table of [
          'profiles',
          'tasks',
          'task_files',
          'task_assignments',
          'submissions',
          'submission_files',
          'events',
          'attendance',
          'points_ledger',
          'email_log',
          'login_attempts',
        ]) {
          const { count } = await supabase.from(table).select('id', { count: 'exact', head: true });
          counts[table] = count || 0;
        }
        const dbBytes = Object.values(counts).reduce((s, c) => s + c * ROW_BYTES_ESTIMATE, 0);

        return res.status(200).json({
          storage: {
            supabase_bytes: taskBytes + submissionBytes,
            task_bytes: taskBytes,
            submission_bytes: submissionBytes,
            supabase_limit: 1024 * 1024 * 1024,
            db_bytes_estimate: dbBytes,
            db_limit: 500 * 1024 * 1024,
            file_count: (taskFiles || []).length + (subFiles || []).length,
            drive_bytes: (subFiles || [])
              .filter((f) => f.provider === 'drive')
              .reduce((s, f) => s + Number(f.size_bytes || 0), 0),
          },
          counts,
          by_task: [...byTask.entries()].map(([taskId, bytes]) => ({
            task_id: taskId,
            title: (tasks || []).find((t) => t.id === taskId)?.title || 'Deleted task',
            bytes,
          })),
          by_trainee: [...byTrainee.entries()].map(([traineeId, bytes]) => ({
            trainee_id: traineeId,
            full_name: (profiles || []).find((p) => p.id === traineeId)?.full_name || 'Deleted trainee',
            bytes,
          })),
          files: {
            task_files: taskFiles || [],
            submission_files: subFiles || [],
          },
        });
      }

      return res.status(400).json({ error: 'Unknown section.' });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const allowed = ['program_name', 'batch_name', 'admin_email', 'admin_whatsapp'];
      for (const key of allowed) {
        if (body[key] !== undefined) await setSetting(key, String(body[key]).trim());
      }
      if (body.require_admin_officer_approval !== undefined) {
        if (typeof body.require_admin_officer_approval !== 'boolean') return res.status(400).json({ error: 'Approval workflow setting must be a boolean.' });
        const { error } = await supabase.from('portal_settings').upsert({ key: 'require_admin_officer_approval', value: body.require_admin_officer_approval, updated_at: new Date().toISOString() }, { onConflict: 'key' });
        if (error) throw error;
      }
      if (body.emails_enabled !== undefined) {
        if (typeof body.emails_enabled !== 'boolean') return res.status(400).json({ error: 'Emails enabled setting must be a boolean.' });
        await setSetting('emails_enabled', body.emails_enabled ? 'true' : 'false');
      }
      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'settings_updated',
        detail: 'Updated Admin Officer email / WhatsApp settings',
      });
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'POST') {
      const body = req.body || {};

      if (action === 'signed-urls') {
        const bucket = body.bucket === BUCKET_TASKS ? BUCKET_TASKS : BUCKET_SUBMISSIONS;
        const paths = Array.isArray(body.paths) ? body.paths.slice(0, 400) : [];
        if (paths.length === 0) return res.status(200).json({ urls: [] });
        const { data, error } = await supabase.storage
          .from(bucket)
          .createSignedUrls(paths, 3600);
        if (error) throw error;
        return res.status(200).json({
          urls: (data || []).filter((u) => u.signedUrl),
        });
      }

      if (action === 'email-send-queued') {
        const result = await sendQueuedEmails();
        return res.status(200).json(result);
      }

      if (action === 'email-retry') {
        const result = await retryEmail(body.id);
        return res.status(200).json(result);
      }

      if (action === 'email-sweep') {
        const result = await runReminderSweep({ force: Boolean(body.force) });
        return res.status(200).json(result);
      }

      if (action === 'email-test') {
        const to = String(body.email || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return res.status(400).json({ error: 'Please enter a valid email address.' });
        if (body.categories === undefined) {
          const result = await sendTestEmail(to);
          return res.status(200).json(result);
        }
        const result = await sendTestEmails(to, body.categories);
        return res.status(200).json(result);
      }

      if (action === 'storage-delete') {
        const paths = [];
        if (body.taskId) {
          const { data: subs } = await supabase
            .from('submissions')
            .select('id')
            .eq('task_id', Number(body.taskId));
          const ids = (subs || []).map((s) => s.id);
          const { data: files } = ids.length
            ? await supabase.from('submission_files').select('*').in('submission_id', ids)
            : { data: [] };
          (files || []).forEach((f) => {
            if (f.provider === 'supabase' && f.storage_path) paths.push(f.storage_path);
          });
          const { data: tFiles } = await supabase
            .from('task_files')
            .select('storage_path')
            .eq('task_id', Number(body.taskId));
          (tFiles || []).forEach((f) => f.storage_path && paths.push(f.storage_path));
          await supabase.from('task_files').delete().eq('task_id', Number(body.taskId));
          if (ids.length) await supabase.from('submission_files').delete().in('submission_id', ids);
        } else if (body.traineeId) {
          const { data: subs } = await supabase
            .from('submissions')
            .select('id')
            .eq('trainee_id', body.traineeId);
          const ids = (subs || []).map((s) => s.id);
          const { data: files } = ids.length
            ? await supabase.from('submission_files').select('*').in('submission_id', ids)
            : { data: [] };
          (files || []).forEach((f) => {
            if (f.provider === 'supabase' && f.storage_path) paths.push(f.storage_path);
          });
          if (ids.length) await supabase.from('submission_files').delete().in('submission_id', ids);
        } else {
          return res.status(400).json({ error: 'Choose a task or a trainee.' });
        }

        const { BUCKET_TASKS: tb, BUCKET_SUBMISSIONS: sb } = { BUCKET_TASKS, BUCKET_SUBMISSIONS };
        const taskPaths = paths.filter((p) => p.startsWith('task-'));
        const subPaths = paths.filter((p) => !p.startsWith('task-'));
        if (taskPaths.length) await supabase.storage.from(tb).remove(taskPaths);
        if (subPaths.length) await supabase.storage.from(sb).remove(subPaths);

        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'storage_cleanup',
          detail: `Deleted ${paths.length} stored file(s)`,
        });
        return res.status(200).json({ deleted: paths.length });
      }

      if (action === 'reset') {
        if (String(body.confirm || '') !== 'RESET') {
          return res.status(400).json({ error: 'Please type RESET to confirm.' });
        }
        // Wipe batch data for a new batch. Supabase Storage files are NOT deleted.
        await supabase.from('submission_files').delete().neq('id', 0);
        await supabase.from('submissions').delete().neq('id', 0);
        await supabase.from('points_ledger').delete().neq('id', 0);
        await supabase.from('attendance').delete().neq('id', 0);
        await supabase.from('events').delete().neq('id', 0);
        await supabase.from('task_assignments').delete().neq('id', 0);
        await supabase.from('task_files').delete().neq('id', 0);
        await supabase.from('tasks').delete().neq('id', 0);
        await supabase.from('email_log').delete().neq('id', 0);
        await supabase.from('login_attempts').delete().neq('id', 0);
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'reset',
          detail: 'Reset batch data for a new batch (storage files kept)',
        });
        return res.status(200).json({ ok: true });
      }

      return res.status(400).json({ error: 'Unknown action.' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('admin error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
