// Email delivery through the Hostinger SMTP mailbox.
// Every email is written to email_log first, so the same email can never be sent
// twice (dedupe_key). When SMTP is not configured the email stays in the outbox
// as "queued" so nothing is lost and the Admin Officer can inspect it.
import nodemailer from 'nodemailer';
import supabase from '../../api/db-client.js';
import { getSettings } from './settings.js';
import { formatPkt, formatPktDate } from './util.js';

function emailLogoUrl() {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://fns-training.vercel.app').replace(/\/$/, '');
  return `${baseUrl}/email-logo.png`;
}

let transporter = null;

function cleanSmtpValue(value) {
  if (value == null) return '';
  const trimmed = String(value).trim();
  const quote = trimmed[0];
  return (quote === '"' || quote === "'") && trimmed.at(-1) === quote
    ? trimmed.slice(1, -1).trim()
    : trimmed;
}

function smtpConfig() {
  return {
    host: cleanSmtpValue(process.env.SMTP_HOST),
    port: Number(cleanSmtpValue(process.env.SMTP_PORT) || 465),
    user: cleanSmtpValue(process.env.SMTP_USER),
    pass: cleanSmtpValue(process.env.SMTP_PASS),
    from: cleanSmtpValue(process.env.SMTP_FROM),
  };
}

export function smtpConfigured() {
  const { host, port, user, pass } = smtpConfig();
  return Boolean(host && user && pass && Number.isInteger(port) && port > 0 && port < 65536);
}

function getTransporter() {
  if (transporter) return transporter;
  if (!smtpConfigured()) return null;
  const { host, port, user, pass } = smtpConfig();
  transporter = nodemailer.createTransport({
    pool: true,
    maxConnections: 1,
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    family: 4,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    auth: { user, pass },
  });
  return transporter;
}

async function sendWithRetry(transport, message) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await transport.sendMail(message);
    } catch (error) {
      const code = String(error?.code || '').toUpperCase();
      const messageText = String(error?.message || '').toUpperCase();
      const transient = code === 'EBUSY' || code === 'ETIMEDOUT' || /\b(EBUSY|ETIMEDOUT)\b/.test(messageText);
      if (!transient || attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 500 : 1000));
    }
  }
}

async function emailsEnabled() {
  const settings = await getSettings();
  return settings.emails_enabled !== 'false';
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function wrap(subject, content) {
  const structured = content && typeof content === 'object' && !Array.isArray(content);
  const template = structured ? content : {
    lead: subject,
    headline: subject,
    greeting: '',
    body: String(content || ''),
    ctaUrl: '',
    ctaLabel: '',
  };
  const lead = escapeHtml(template.lead || subject);
  const headline = escapeHtml(template.headline || subject).replace(/\\n/g, '<br />');
  const greeting = template.greeting ? `<p class="copy greeting">Hello ${escapeHtml(template.greeting)},</p>` : '';
  const body = template.body || '';
  const cta = template.ctaUrl ? `<p class="cta-wrap"><a class="cta" href="${escapeHtml(template.ctaUrl)}" style="display:inline-block;border-radius:9999px;background:#146C38;color:#fff;text-decoration:none;padding:14px 32px;font-size:15px;line-height:1.2;font-weight:600">${escapeHtml(template.ctaLabel || 'Open the app')}</a></p>` : '';
  if (template.minimalTask) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(subject)}</title><style>:root{color-scheme:light dark;supported-color-schemes:light dark}body{margin:0!important;padding:0!important;background:#fff!important;color:#202124!important;font-family:Arial,Helvetica,sans-serif}.email-shell{box-sizing:border-box;width:100%;max-width:560px;margin:0 auto;padding:32px 24px;background:#fff;color:#202124}.brand{display:block;width:auto;height:52px;margin:0 0 24px;border:0}.copy{margin:0 0 12px;font-size:15px;line-height:1.55;color:#4b5563}.cta-wrap{margin:24px 0 0}.cta{display:inline-block;border-radius:9999px;background:#146C38;color:#fff!important;text-decoration:none;padding:14px 32px;font-size:15px;line-height:1.2;font-weight:700}.divider{border:0;border-top:1px solid #E5E7EB;margin:32px 0 18px}.footer{margin:0;font-size:12px;line-height:1.6;color:#6b7280}.footer a{color:#4b5563;text-decoration:underline}@media(prefers-color-scheme:dark){body,.email-shell{background:#141414!important;color:#f5f5f5!important}.copy{color:#d1d5db!important}.divider{border-top-color:#2E2E2E!important}.footer,.footer a{color:#a3a3a3!important}}</style></head><body bgcolor="#FFFFFF" style="margin:0;padding:0;background:#FFFFFF;color:#202124;font-family:Arial,Helvetica,sans-serif"><div class="email-shell" style="max-width:560px;margin:0 auto;padding:32px 24px;background:#FFFFFF;color:#202124"><img class="brand" src="${escapeHtml(emailLogoUrl())}" alt="First Noble Step" height="52" style="display:block;height:52px;width:auto;margin:0 0 24px;border:0" /><p class="copy" style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#4b5563">Hello ${escapeHtml(template.greeting)},</p><div class="copy" style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#4b5563">${template.body}</div>${cta}${template.secondaryHtml || ''}<hr class="divider" style="border:0;border-top:1px solid #E5E7EB;margin:32px 0 18px" /><p class="footer" style="margin:0;font-size:12px;line-height:1.6;color:#6b7280">First Noble Step Private Limited<br />129 CCA-3, Block-X, DHA Phase 7, Lahore, Pakistan<br /><a href="mailto:support@firstnoblestep.com" style="color:#4b5563">support@firstnoblestep.com</a> &middot; <a href="https://firstnoblestep.com" style="color:#4b5563">firstnoblestep.com</a></p></div></body></html>`;
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(subject)}</title><style>
    :root{color-scheme:light dark;supported-color-schemes:light dark}body{margin:0!important;padding:0!important;background:#fff!important;color:#202124!important;font-family:Arial,Helvetica,sans-serif}.email-shell{box-sizing:border-box;width:100%;max-width:560px;margin:0 auto;padding:32px 24px;background:#fff;color:#202124}.lead{margin:0 0 18px;font-size:15px;line-height:1.45;font-weight:700;color:#202124}.brand{display:block;width:auto;height:52px;margin:0 0 22px}.hero{margin:0 0 24px;font-size:34px;line-height:1.15;letter-spacing:-1.1px;font-weight:700;color:#171717}.copy{margin:0 0 14px;font-size:15px;line-height:1.55;color:#4b5563}.greeting{font-size:16px;margin:0 0 14px}.copy-body p{margin:0 0 6px;font-size:15px;line-height:1.55}.cta-wrap{margin:26px 0 36px}.cta{display:inline-block;border-radius:9999px;background:#146C38;color:#fff!important;text-decoration:none;padding:14px 32px;font-size:15px;line-height:1.2;font-weight:600}.divider{border:0;border-top:1px solid #E5E7EB;margin:0 0 18px}.footer{margin:0;font-size:12px;line-height:1.6;color:#6b7280}.footer a{color:#4b5563;text-decoration:underline}@media(prefers-color-scheme:dark){body{background:#141414!important;color:#f5f5f5!important}.email-shell{background:#141414!important;color:#f5f5f5!important}.lead,.hero{color:#f5f5f5!important}.copy{color:#d1d5db!important}.divider{border-top-color:#2E2E2E!important}.footer,.footer a{color:#a3a3a3!important}}
    </style></head><body bgcolor="#FFFFFF" style="margin:0;padding:0;background:#FFFFFF;color:#202124;font-family:Arial,Helvetica,sans-serif"><div class="email-shell" style="max-width:560px;margin:0 auto;padding:32px 24px;background:#FFFFFF;color:#202124">
    <p class="lead" style="margin:0 0 18px;font-size:15px;line-height:1.45;font-weight:700">${lead}</p>
    <img class="brand" src="${escapeHtml(emailLogoUrl())}" alt="First Noble Step" height="52" style="display:block;height:52px;width:auto;margin:0 0 22px;border:0" />
    <h1 class="hero" style="margin:0 0 24px;font-size:34px;line-height:1.15;letter-spacing:-1.1px;font-weight:700;color:#171717">${headline}</h1>
    ${greeting}<div class="copy copy-body" style="margin:0;font-size:15px;line-height:1.55;color:#4b5563">${body}</div>${cta}
    <hr class="divider" style="border:0;border-top:1px solid #E5E7EB;margin:0 0 18px" />
    <p class="footer" style="margin:0;font-size:12px;line-height:1.6;color:#6b7280">First Noble Step Private Limited<br />129 CCA-3, Block-X, DHA Phase 7, Lahore, Pakistan<br /><a href="mailto:support@firstnoblestep.com" style="color:#4b5563">support@firstnoblestep.com</a> &middot; <a href="https://firstnoblestep.com" style="color:#4b5563">firstnoblestep.com</a></p>
  </div></body></html>`;
}

export async function sendEmail({
  to,
  subject,
  html,
  dedupeKey = null,
  category = 'general',
  traineeId = null,
}) {
  if (!to) return { skipped: true, reason: 'no recipient' };
  // Global pause: no log row either, so dedupe keys are not burned and reminders can still fire after emails are re-enabled.
  if (!(await emailsEnabled())) return { skipped: true, reason: 'emails disabled' };
  if (dedupeKey) {
    const { data: existing } = await supabase
      .from('email_log')
      .select('id')
      .eq('dedupe_key', dedupeKey)
      .maybeSingle();
    if (existing) return { skipped: true, reason: 'already sent' };
  }
  const body = wrap(subject, html);
  const { data: row, error } = await supabase
    .from('email_log')
    .insert({
      dedupe_key: dedupeKey,
      recipient: to,
      trainee_id: traineeId,
      subject,
      body_html: body,
      category,
      status: 'queued',
    })
    .select()
    .single();
  if (error) {
    console.error('email log insert failed', error);
    return { failed: true };
  }
  const t = getTransporter();
  if (!t) {
    await supabase
      .from('email_log')
      .update({ status: 'queued', error: 'SMTP not configured — waiting in outbox' })
      .eq('id', row.id);
    return { queued: true };
  }
  try {
    const { from, user } = smtpConfig();
    await sendWithRetry(t, {
      from: from || user,
      to,
      subject,
      html: body,
    });
    await supabase
      .from('email_log')
      .update({ status: 'sent', sent_at: new Date().toISOString(), error: null })
      .eq('id', row.id);
    return { sent: true };
  } catch (err) {
    await supabase
      .from('email_log')
      .update({ status: 'failed', error: String(err.message || err).slice(0, 400) })
      .eq('id', row.id);
    return { failed: true };
  }
}

/** Mark a reminder as permanently skipped so it can never fire later. */
export async function markSkipped({ dedupeKey, recipient, category, subject }) {
  const { data: existing } = await supabase
    .from('email_log')
    .select('id')
    .eq('dedupe_key', dedupeKey)
    .maybeSingle();
  if (existing) return;
  await supabase.from('email_log').insert({
    dedupe_key: dedupeKey,
    recipient: recipient || '',
    subject: subject || 'Skipped reminder',
    category,
    status: 'skipped',
  });
}

export async function sendQueuedEmails({ id = null } = {}) {
  if (!(await emailsEnabled())) return { sent: 0, failed: 0, reason: 'Emails are disabled globally. Queued emails were not sent.' };
  const t = getTransporter();
  if (!t) return { sent: 0, failed: 0, reason: 'SMTP is not configured.' };
  let query = supabase.from('email_log').select('id,recipient,subject,body_html,category,trainee_id,dedupe_key').eq('status', 'queued').order('created_at', { ascending: true }).limit(id ? 1 : 500);
  if (id !== null) query = query.eq('id', Number(id));
  const { data: rows, error: listError } = await query;
  if (listError) throw listError;
  let sent = 0;
  let failed = 0;
  for (const row of rows || []) {
    const eventMailMatch = String(row.dedupe_key || '').match(/^content-email:event:(\d+):/);
    if (row.category === 'event' && eventMailMatch && row.trainee_id) {
      const [{ data: linkedEvent }, { data: recipientProfile }] = await Promise.all([
        supabase.from('events').select('type').eq('id', Number(eventMailMatch[1])).maybeSingle(),
        supabase.from('profiles').select('is_lahore,enrollment_status,is_deleted').eq('id', row.trainee_id).maybeSingle(),
      ]);
      if (linkedEvent?.type === 'professional_visit' && (!recipientProfile || recipientProfile.is_lahore !== true || recipientProfile.is_deleted || recipientProfile.enrollment_status !== 'active')) {
        await supabase.from('email_log').update({ status: 'skipped', error: 'Physical event email is restricted to active Lahore trainees.' }).eq('id', row.id).eq('status', 'queued');
        continue;
      }
    }
    const { data: claimed, error: claimError } = await supabase.from('email_log').update({ status: 'sending', error: null }).eq('id', row.id).eq('status', 'queued').select('id').maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) continue;
    try {
      const { from, user } = smtpConfig();
      await sendWithRetry(t, { from: from || user, to: row.recipient, subject: row.subject, html: withPublicLogo(row.body_html) });
      const { error } = await supabase.from('email_log').update({ status: 'sent', sent_at: new Date().toISOString(), error: null }).eq('id', row.id);
      if (error) throw error;
      sent += 1;
    } catch (err) {
      const message = String(err?.message || err).slice(0, 400);
      await supabase.from('email_log').update({ status: 'failed', error: message }).eq('id', row.id);
      failed += 1;
    }
  }
  return { sent, failed };
}

export async function retryEmail(id) {
  const { data, error } = await supabase.from('email_log').update({ status: 'queued', error: null }).eq('id', Number(id)).in('status', ['queued', 'failed']).select('id').maybeSingle();
  if (error) throw error;
  if (!data) return { sent: 0, failed: 0, reason: 'Email is not retryable.' };
  return sendQueuedEmails({ id: data.id });
}

/** Diagnostic send straight over SMTP. Bypasses the global emails toggle on purpose. */
export async function sendTestEmail(to) {
  const t = getTransporter();
  if (!t) return { failed: true, reason: 'SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM, then try again.' };
  const subject = 'Test email - Training Program';
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://fns-training.vercel.app').replace(/\/$/, '');
  const body = wrap(subject, {
    lead: subject,
    headline: 'Email configuration works',
    greeting: 'Admin Officer',
    body: '<p>This is a test email from Training Program Admin Settings. If you received this, your SMTP email configuration is working.</p><p>Test emails are sent directly and work even when global system emails are OFF.</p>',
    ctaUrl: appUrl,
    ctaLabel: 'Open the app',
  });
  try {
    const { from, user } = smtpConfig();
    await sendWithRetry(t, { from: from || user, to, subject, html: body });
    return { sent: true };
  } catch (err) {
    return { failed: true, reason: String(err.message || err).slice(0, 400) };
  }
}

function buildTestTemplates() {
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://fns-training.vercel.app').replace(/\/$/, '');
  const futureIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const sampleTask = {
    title: 'Sample Task',
    description: 'This is a sample task description for testing.',
    deadline: futureIso,
  };
  const sampleEventBase = {
    id: 0,
    starts_at: futureIso,
    message: 'This is a sample message for testing.',
    location: 'Sample Location',
    venue: 'Sample Location',
    meeting_link: 'https://example.com/meeting',
  };
  const genericSubject = 'Test email - Training Program';
  const genericHtml = {
    lead: genericSubject,
    headline: 'Email configuration works',
    greeting: 'Admin Officer',
    body: '<p>This is a test email from Training Program Admin Settings. If you received this, your SMTP email configuration is working.</p><p>Test emails are sent directly and work even when global system emails are OFF.</p>',
    ctaUrl: appUrl,
    ctaLabel: 'Open the app',
  };
  return {
    tasks: [
      { label: 'New task', subject: `New task: ${sampleTask.title}`, html: taskEmailHtml({ traineeName: 'Test Trainee', task: sampleTask, kind: 'new', appUrl }) },
      { label: 'Reminder (1 day before)', subject: `Reminder: ${sampleTask.title} is due tomorrow`, html: taskEmailHtml({ traineeName: 'Test Trainee', task: sampleTask, kind: 'reminder_before', appUrl }) },
      { label: 'Reminder (deadline day)', subject: `Last day: ${sampleTask.title} is due tonight`, html: taskEmailHtml({ traineeName: 'Test Trainee', task: sampleTask, kind: 'reminder_day', appUrl }) },
      { label: 'Overdue', subject: `Overdue: ${sampleTask.title}`, html: taskEmailHtml({ traineeName: 'Test Trainee', task: sampleTask, kind: 'overdue', appUrl }) },
      { label: 'Deadline changed', subject: `Task deadline updated: ${sampleTask.title}`, html: taskEmailHtml({ traineeName: 'Test Trainee', task: sampleTask, kind: 'deadline_changed', appUrl }) },
      { label: 'Submission approved', subject: `Approved: ${sampleTask.title}`, html: decisionEmailHtml({ traineeName: 'Test Trainee', task: sampleTask, decision: 'approved', feedback: 'Sample feedback for testing.', appUrl }) },
      { label: 'Submission returned', subject: `Feedback on your submission: ${sampleTask.title}`, html: decisionEmailHtml({ traineeName: 'Test Trainee', task: sampleTask, decision: 'rejected', feedback: 'Sample feedback for testing.', appUrl }) },
    ],
    events: [
      { label: 'Event', subject: 'Upcoming event: Sample Event', html: eventEmailHtml({ traineeName: 'Test Trainee', event: { ...sampleEventBase, type: 'professional_visit', title: 'Sample Event' }, appUrl }) },
    ],
    sessions: [
      { label: 'Session', subject: 'Upcoming event: Sample Session', html: eventEmailHtml({ traineeName: 'Test Trainee', event: { ...sampleEventBase, type: 'learning_session', title: 'Sample Session' }, appUrl }) },
    ],
    debates: [
      { label: 'Debate', subject: 'Upcoming event: Sample Debate', html: eventEmailHtml({ traineeName: 'Test Trainee', event: { ...sampleEventBase, type: 'public_speaking_talk', title: 'Sample Debate' }, appUrl }) },
    ],
    announcements: [
      { label: 'Announcement', subject: 'Announcement: Sample Announcement', html: eventEmailHtml({ traineeName: 'Test Trainee', event: { ...sampleEventBase, type: 'announcement', title: 'Sample Announcement', announcement_date: futureIso.slice(0, 10), announcement_time: '10:00' }, appUrl }) },
    ],
    admin: [
      { label: 'Admin: new submission', subject: `New submission: Test Trainee — ${sampleTask.title}`, html: `<p><strong>Test Trainee</strong> submitted work for <strong>${sampleTask.title}</strong>.</p><p>Time: <strong>${formatPkt(futureIso)}</strong> (Asia/Karachi)</p><p>Files: sample-file.pdf</p><p><a href="${appUrl}/admin/review/0" style="background:#0d9488;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;display:inline-block;font-weight:600">Review this submission</a></p>` },
      { label: 'Admin: post-deadline summary', subject: `Post-deadline summary: ${sampleTask.title}`, html: `<p><strong>${sampleTask.title}</strong> closed on ${formatPkt(futureIso)} (Asia/Karachi).</p><p>Submissions received: <strong>1</strong> (late: 0)</p><p><strong>Submitted:</strong> Test Trainee</p><p><strong>Did not submit:</strong> —</p>` },
    ],
    generic: [
      { label: 'SMTP test', subject: genericSubject, html: genericHtml },
    ],
  };
}

/**
 * Category test send straight over SMTP. Bypasses the global emails toggle,
 * never writes to email_log, and only ever sends to `to` (never to trainees).
 * Empty categories fall back to the generic SMTP test (old behaviour).
 */
export async function sendTestEmails(to, categories = []) {
  const t = getTransporter();
  if (!t) return { sent: 0, failed: 1, total: 1, details: [], reason: 'SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM, then try again.' };
  const allowed = ['tasks', 'events', 'sessions', 'debates', 'announcements', 'all'];
  const selected = Array.isArray(categories) ? categories.filter((c) => allowed.includes(c)) : [];
  const byCategory = buildTestTemplates();
  let templates;
  if (selected.length === 0) {
    templates = byCategory.generic;
  } else if (selected.includes('all')) {
    templates = [...byCategory.tasks, ...byCategory.events, ...byCategory.sessions, ...byCategory.debates, ...byCategory.announcements, ...byCategory.admin, ...byCategory.generic];
  } else {
    templates = [];
    for (const cat of selected) templates.push(...byCategory[cat]);
  }
  const details = [];
  let sent = 0;
  let failed = 0;
  const { from, user } = smtpConfig();
  for (const tpl of templates) {
    const body = wrap(tpl.subject, tpl.html);
    try {
      await sendWithRetry(t, { from: from || user, to, subject: tpl.subject, html: body });
      sent += 1;
      details.push({ label: tpl.label, subject: tpl.subject, sent: true });
    } catch (err) {
      failed += 1;
      details.push({ label: tpl.label, subject: tpl.subject, sent: false, reason: String(err.message || err).slice(0, 400) });
    }
  }
  return { sent, failed, total: templates.length, details };
}

export async function hasLog(dedupeKey) {
  const { data } = await supabase
    .from('email_log')
    .select('id')
    .eq('dedupe_key', dedupeKey)
    .maybeSingle();
  return Boolean(data);
}

export async function notifyAdmin({ subject, html, dedupeKey, category = 'admin' }) {
  const settings = await getSettings();
  const to = settings.admin_email || process.env.ADMIN_OFFICER_EMAIL;
  if (!to) return { skipped: true, reason: 'no admin email' };
  return sendEmail({ to, subject, html, dedupeKey, category });
}

// ---------------------------------------------------------------- templates

function withPublicLogo(html) {
  return String(html || '').replace(/<img\b[^>]*>/gi, (image) =>
    /alt=(['"])First Noble Step\1/i.test(image)
      ? `<img src="${escapeHtml(emailLogoUrl())}" alt="First Noble Step" height="52" style="display:block;height:52px;width:auto;border:0" />`
      : image
  );
}

function emailLine(label, value) {
  if (!value) return '';
  return `<p style="margin:0 0 6px;font-size:15px;line-height:1.55;color:#4b5563"><strong>${label}:</strong> ${value}</p>`;
}

export function taskEmailHtml({ traineeName, task, kind, appUrl }) {
  const title = escapeHtml(task.title);
  const deadline = escapeHtml(formatPktDate(task.deadline));
  const description = task.description ? emailLine('Details', escapeHtml(task.description).replace(/\\n/g, '<br />')) : '';
  const intro = kind === 'new'
    ? 'A new task has been assigned to you!'
    : kind === 'deadline_changed'
      ? 'The deadline for your task has been updated. Please note the new date below:'
      : kind === 'reminder_before'
        ? 'This is a friendly reminder that your task is due tomorrow. Please review the details below:'
        : kind === 'reminder_day'
          ? 'Your task is due today. Please submit your work by the deadline below:'
          : kind === 'reminder_2days'
            ? 'This is a friendly reminder that your task is due in 2 days. Please review the details below:'
            : 'Your task deadline has passed. Late submissions are still accepted, so please submit your work as soon as possible:';
  return {
    greeting: traineeName,
    lead: kind === 'new' ? `New task assigned: ${task.title}.` : kind === 'deadline_changed' ? 'Task deadline updated.' : 'Task reminder.',
    headline: kind === 'new' ? 'Your new task\\nis ready.' : kind === 'deadline_changed' ? 'Your task deadline\\nhas changed.' : kind === 'reminder_before' ? 'Your task is due\\ntomorrow.' : kind === 'reminder_day' ? 'Your task is due\\ntoday.' : kind === 'reminder_2days' ? 'Your task is due\\nin 2 days.' : 'Your task is\\noverdue.',
    body: `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#4b5563">${intro}</p><div>${emailLine('Task', title)}${emailLine(kind === 'new' ? 'Deadline' : 'Date', deadline)}${kind === 'new' ? '' : description}</div>`,
    ctaUrl: appUrl,
    ctaLabel: kind === 'new' ? 'Open Task' : 'Open the app',
    minimalTask: kind === 'new',
  };
}

export function decisionEmailHtml({ traineeName, task, decision, feedback, appUrl }) {
  const approved = decision === 'approved';
  const result = approved ? 'Approved' : 'Returned for revision';
  const feedbackLine = feedback ? emailLine('Feedback', escapeHtml(feedback).replace(/\\n/g, '<br />')) : '';
  return {
    lead: 'Assignment reviewed.',
    headline: 'Your submission\\nhas been reviewed.',
    greeting: traineeName,
    body: `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#4b5563">${approved ? 'Your work has been reviewed. Well done!' : 'Your submission has been reviewed. Please read the feedback and update your work.'}</p><div>${emailLine('Assignment', escapeHtml(task.title))}${emailLine('Result', result)}${feedbackLine}</div>`,
    ctaUrl: appUrl,
    ctaLabel: 'Open the app',
  };
}

function formatPktTime(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

export function eventEmailHtml({ traineeName, event, appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://fns-training.vercel.app' }) {
  const title = escapeHtml(event.title);
  const isAnnouncement = event.type === 'announcement';
  const isDebate = event.type === 'public_speaking_talk';
  const isSession = ['learning_session', 'workshop_other'].includes(event.type);
  const isEvent = !isAnnouncement && !isDebate && !isSession;
  const itemLabel = isAnnouncement ? 'Announcement' : isDebate ? 'Debate' : isSession ? 'Session' : 'Event';
  const intro = isAnnouncement
    ? 'A new announcement has been posted:'
    : isDebate
      ? 'A new debate session has been scheduled for you!'
      : isSession
        ? 'A new session has been scheduled for you!'
        : 'A new event has been scheduled for you!';
  const rawLocation = isEvent
    ? event.location || event.venue || ''
    : !isAnnouncement ? event.meeting_link || event.location || '' : '';
  const isUrl = /^https?:\/\//i.test(rawLocation);
  const mapUrl = isEvent && rawLocation
    ? isUrl ? rawLocation : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(rawLocation.trim())}`
    : '';
  const locationValue = isEvent && mapUrl
    ? `<a href="${escapeHtml(mapUrl)}" style="color:#146C38;text-decoration:underline">Click to open Maps</a>`
    : isUrl
      ? `<a href="${escapeHtml(rawLocation)}" style="color:#146C38;text-decoration:underline">${escapeHtml(rawLocation)}</a>`
      : escapeHtml(rawLocation);
  const date = escapeHtml(isAnnouncement
    ? event.announcement_date ? formatPktDate(`${event.announcement_date}T12:00:00+05:00`) : ''
    : formatPktDate(event.starts_at));
  const announcementTime = event.announcement_time ? String(event.announcement_time).slice(0, 5) : '';
  const time = escapeHtml(isAnnouncement
    ? announcementTime ? formatPktTime(`2000-01-01T${announcementTime}:00+05:00`) : ''
    : formatPktTime(event.starts_at));
  const details = event.message
    ? `<p style="margin:0 0 6px;font-size:15px;line-height:1.55;color:#4b5563"><strong>Details:</strong><br /><span style="white-space:pre-line">${escapeHtml(event.message)}</span></p>`
    : '';
  const rows = isAnnouncement
    ? `${emailLine('Announcement', title)}${emailLine('Date', date)}${emailLine('Time', time)}${details}`
    : `${emailLine(itemLabel, title)}${emailLine('Date', date)}${emailLine('Time', time)}${emailLine(isEvent ? 'Location' : 'Meeting Link', locationValue)}${isAnnouncement ? '' : details}`;
  const baseUrl = String(appUrl || process.env.NEXT_PUBLIC_APP_URL || 'https://fns-training.vercel.app').replace(/\/$/, '');
  const pagePath = isAnnouncement ? '/trainee' : isEvent ? '/trainee/events' : '/trainee/sessions';
  const filter = new Date(event.starts_at).getTime() >= Date.now() ? 'upcoming' : 'past';
  const portalUrl = isAnnouncement
    ? `${baseUrl}${pagePath}`
    : `${baseUrl}${pagePath}?targetType=event&targetId=${encodeURIComponent(event.id)}&filter=${filter}`;
  const meetingUrl = !isEvent && !isAnnouncement && isUrl;
  const ctaUrl = meetingUrl ? rawLocation : portalUrl;
  const ctaLabel = isAnnouncement ? 'Open Portal' : isEvent ? 'Open Event' : meetingUrl ? 'Join Meeting' : 'Open Session';
  const secondaryHtml = meetingUrl
    ? `<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#6b7280"><a href="${escapeHtml(portalUrl)}" style="color:#146C38;text-decoration:underline">Open in the trainee portal</a></p>`
    : '';

  return {
    greeting: traineeName,
    body: `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#4b5563">${intro}</p><div>${rows}</div>`,
    ctaUrl,
    ctaLabel,
    secondaryHtml,
    minimalTask: true,
  };
}
