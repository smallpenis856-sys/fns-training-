// Automatic reminder engine (no manual reminder button anywhere).
// Per trainee + task:
//   1. New task email        — sent immediately when the task is assigned
//   2. Reminder 1 day before — ~9:00 AM Asia/Karachi
//   3. Reminder on deadline day
//   4. ONE overdue reminder, the day after the deadline (once, never repeated)
// Reminders stop as soon as the trainee has a submission waiting for review,
// stop permanently after an approval, and resume (only the ones not sent yet)
// after a rejection.
import supabase from '../../api/db-client.js';
import { sendEmail, notifyAdmin, hasLog, markSkipped, sendQueuedEmails, taskEmailHtml } from './email.js';
import {
  TZ,
  addDays,
  formatPkt,
  pktAt,
  pktDateString,
  pktHour,
} from './util.js';

export function reminderHour() {
  return Number(process.env.REMINDER_HOUR_PKT || 9);
}

export function appUrl() {
  return process.env.APP_URL || process.env.VITE_APP_URL || 'https://www.fnstraining.online';
}

function reminderPlan(deadlineIso) {
  const hour = reminderHour();
  const d = pktDateString(new Date(deadlineIso));
  return [
    { kind: 'reminder_before', at: pktAt(addDays(d, -1), hour) },
    { kind: 'reminder_day', at: pktAt(d, hour) },
    { kind: 'overdue', at: pktAt(addDays(d, 1), hour) },
  ];
}

const SUBJECT = {
  reminder_before: (task) => `Reminder: ${task.title} is due tomorrow`,
  reminder_day: (task) => `Last day: ${task.title} is due tonight`,
  overdue: (task) => `Overdue: ${task.title}`,
};

/**
 * When a deadline moves, reminders whose time has already passed are skipped so
 * the trainee never receives an out-of-date reminder.
 */
export async function skipPastReminders(taskId, deadlineIso) {
  const { data: assignments } = await supabase
    .from('task_assignments')
    .select('trainee_id')
    .eq('task_id', taskId);
  const { data: task } = await supabase.from('tasks').select('*').eq('id', taskId).maybeSingle();
  if (!task) return;
  const now = Date.now();
  for (const a of assignments || []) {
    for (const r of reminderPlan(deadlineIso)) {
      if (r.at.getTime() < now) {
        await markSkipped({
          dedupeKey: `${r.kind}:${taskId}:${a.trainee_id}`,
          recipient: '',
          category: r.kind,
          subject: SUBJECT[r.kind](task),
        });
      }
    }
  }
}

export async function runReminderSweep({ force = false } = {}) {
  const queued = await sendQueuedEmails();
  const hour = reminderHour();
  const now = new Date();
  if (!force && pktHour(now) < hour) {
    return { ran: false, reason: `Reminders send at ${hour}:00 Asia/Karachi`, sent: queued.sent, queuedFailed: queued.failed };
  }

  const { data: tasks } = await supabase.from('tasks').select('*').eq('approval_status', 'approved').order('deadline');
  const { data: assignments } = await supabase.from('task_assignments').select('task_id,trainee_id');
  const { data: submissions } = await supabase
    .from('submissions')
    .select('id,task_id,trainee_id,status,is_late,submitted_at');
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id,full_name,real_email,is_deleted,role')
    .eq('role', 'trainee')
    .eq('is_deleted', false)
    .eq('enrollment_status', 'active')
    .eq('is_hidden', false);

  const profileById = new Map((profiles || []).map((p) => [p.id, p]));
  const subsByKey = new Map();
  (submissions || []).forEach((s) => {
    const key = `${s.task_id}:${s.trainee_id}`;
    if (!subsByKey.has(key)) subsByKey.set(key, []);
    subsByKey.get(key).push(s);
  });

  let sent = queued.sent;
  let skipped = queued.failed;
  const url = appUrl();

  for (const task of tasks || []) {
    const assigned = (assignments || [])
      .filter((a) => a.task_id === task.id)
      .map((a) => a.trainee_id)
      .filter((id) => profileById.has(id) && !profileById.get(id).is_deleted);
    if (assigned.length === 0) continue;

    const plan = reminderPlan(task.deadline);
    const submittedNames = [];
    const missingNames = [];

    for (const traineeId of assigned) {
      const profile = profileById.get(traineeId);
      const subs = subsByKey.get(`${task.id}:${traineeId}`) || [];
      const hasApproved = subs.some((s) => s.status === 'approved');
      const hasWaiting = subs.some((s) => s.status === 'submitted');
      if (subs.length > 0) submittedNames.push(profile.full_name);
      else missingNames.push(profile.full_name);

      // Approved → stop permanently. Waiting for review → pause for now.
      if (hasApproved || hasWaiting) continue;

      for (const r of plan) {
        if (r.at.getTime() > now.getTime()) continue;
        const dedupeKey = `${r.kind}:${task.id}:${traineeId}`;
        if (await hasLog(dedupeKey)) continue;
        const res = await sendEmail({
          to: profile.real_email,
          subject: SUBJECT[r.kind](task),
          html: taskEmailHtml({
            traineeName: profile.full_name.split(' ')[0],
            task,
            kind: r.kind,
            appUrl: url,
          }),
          dedupeKey,
          category: r.kind,
          traineeId,
        });
        if (res.sent || res.queued) sent += 1;
        else skipped += 1;
      }
    }

    // Post-deadline summary for the Admin Officer (once per task).
    const overdueAt = plan[2].at;
    if (overdueAt.getTime() <= now.getTime()) {
      const key = `postdeadline:${task.id}`;
      if (!(await hasLog(key))) {
        const lateCount = (submissions || []).filter(
          (s) => s.task_id === task.id && s.is_late
        ).length;
        await notifyAdmin({
          subject: `Post-deadline summary: ${task.title}`,
          dedupeKey: key,
          category: 'admin_summary',
          html: `<p><strong>${task.title}</strong> closed on ${formatPkt(task.deadline)} (${TZ}).</p>
            <p>Submissions received: <strong>${submittedNames.length}</strong> (late: ${lateCount})</p>
            <p><strong>Submitted:</strong> ${submittedNames.join(', ') || '—'}</p>
            <p><strong>Did not submit:</strong> ${missingNames.join(', ') || '—'}</p>`,
        });
      }
    }
  }

  return { ran: true, sent, skipped };
}
