// Email delivery through the Hostinger SMTP mailbox.
// Every email is written to email_log first, so the same email can never be sent
// twice (dedupe_key). When SMTP is not configured the email stays in the outbox
// as "queued" so nothing is lost and the Admin Officer can inspect it.
import nodemailer from 'nodemailer';
import supabase from '../../api/db-client.js';
import { getSettings } from './settings.js';
import { formatPkt } from './util.js';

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

function waLink(settings) {
  const digits = String(settings.admin_whatsapp || '').replace(/[^\d]/g, '');
  return digits ? `https://wa.me/${digits}` : '';
}

function wrap(subject, inner, settings) {
  const link = waLink(settings);
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2937">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px;border:1px solid #e5e7eb">
    <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#0d9488;font-weight:700;margin-bottom:10px">${settings.program_name}</div>
    <h1 style="font-size:20px;margin:0 0 16px">${subject}</h1>
    <div style="font-size:15px;line-height:1.6">${inner}</div>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 16px" />
    <p style="font-size:13px;color:#6b7280;line-height:1.6;margin:0">
      Please do not reply to this email. For any question, message your Admin Officer on WhatsApp${
        link ? `: <a href="${link}" style="color:#0d9488">${link}</a>` : '.'
      }
    </p>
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
  if (dedupeKey) {
    const { data: existing } = await supabase
      .from('email_log')
      .select('id')
      .eq('dedupe_key', dedupeKey)
      .maybeSingle();
    if (existing) return { skipped: true, reason: 'already sent' };
  }
  const settings = await getSettings();
  const body = wrap(subject, html, settings);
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
  const t = getTransporter();
  if (!t) return { sent: 0, failed: 0, reason: 'SMTP is not configured.' };
  let query = supabase.from('email_log').select('id,recipient,subject,body_html').eq('status', 'queued').order('created_at', { ascending: true }).limit(id ? 1 : 500);
  if (id !== null) query = query.eq('id', Number(id));
  const { data: rows, error: listError } = await query;
  if (listError) throw listError;
  let sent = 0;
  let failed = 0;
  for (const row of rows || []) {
    const { data: claimed, error: claimError } = await supabase.from('email_log').update({ status: 'sending', error: null }).eq('id', row.id).eq('status', 'queued').select('id').maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) continue;
    try {
      const { from, user } = smtpConfig();
      await sendWithRetry(t, { from: from || user, to: row.recipient, subject: row.subject, html: row.body_html });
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

export function taskEmailHtml({ traineeName, task, kind, appUrl }) {
  const deadline = formatPkt(task.deadline);
  const open = `<p><a href="${appUrl}" style="background:#0d9488;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;display:inline-block;font-weight:600">Open the app</a></p>`;
  if (kind === 'new') {
    return `<p>Hi ${traineeName},</p><p>Your new task for this week is ready: <strong>${task.title}</strong>.</p><p>Deadline: <strong>${deadline}</strong> (Asia/Karachi).</p>${open}`;
  }
  if (kind === 'deadline_changed') {
    return `<p>Hi ${traineeName},</p><p>The deadline for <strong>${task.title}</strong> has changed.</p><p>New deadline: <strong>${deadline}</strong> (Asia/Karachi).</p>${open}`;
  }
  if (kind === 'reminder_before') {
    return `<p>Hi ${traineeName},</p><p>Friendly reminder: <strong>${task.title}</strong> is due tomorrow at 11:59 PM.</p><p>Deadline: <strong>${deadline}</strong>.</p>${open}`;
  }
  if (kind === 'reminder_day') {
    return `<p>Hi ${traineeName},</p><p>Today is the last day to submit <strong>${task.title}</strong>.</p><p>Deadline: <strong>${deadline}</strong> (11:59 PM, Asia/Karachi).</p>${open}`;
  }
  return `<p>Hi ${traineeName},</p><p><strong>${task.title}</strong> is now overdue and we have not received your work yet.</p><p>Please submit it as soon as you can — late submissions are still accepted.</p>${open}`;
}

export function decisionEmailHtml({ traineeName, task, decision, grade, feedback, appUrl }) {
  const open = `<p><a href="${appUrl}" style="background:#0d9488;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;display:inline-block;font-weight:600">See your feedback</a></p>`;
  const fb = feedback
    ? `<p style="background:#f9fafb;border-left:4px solid #0d9488;padding:12px 14px;border-radius:8px">${feedback}</p>`
    : '';
  if (decision === 'approved') {
    return `<p>Hi ${traineeName},</p><p>Great work! Your submission for <strong>${task.title}</strong> has been approved with grade <strong>${grade}</strong>.</p>${fb}${open}`;
  }
  return `<p>Hi ${traineeName},</p><p>Your submission for <strong>${task.title}</strong> was not approved this time. Please read the feedback and submit again — you can submit as many times as you need.</p>${fb}${open}`;
}

export function eventEmailHtml({ traineeName, event }) {
  const when = formatPkt(event.starts_at);
  const msg = event.message ? `<p style="background:#f9fafb;padding:12px 14px;border-radius:8px">${event.message}</p>` : '';
  return `<p>Hi ${traineeName},</p><p>${event.type === 'announcement' ? 'New announcement' : 'Upcoming event'}: <strong>${event.title}</strong>.</p><p>When: <strong>${when}</strong> (Asia/Karachi).</p>${msg}`;
}
