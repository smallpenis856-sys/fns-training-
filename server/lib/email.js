// Email delivery through the Hostinger SMTP mailbox.
// Every email is written to email_log first, so the same email can never be sent
// twice (dedupe_key). When SMTP is not configured the email stays in the outbox
// as "queued" so nothing is lost and the Admin Officer can inspect it.
import nodemailer from 'nodemailer';
import supabase from '../../api/db-client.js';
import { getSettings } from './settings.js';
import { formatPktDate } from './util.js';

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
          : 'Your task deadline has passed. Late submissions are still accepted, so please submit your work as soon as possible:';
  return {
    greeting: traineeName,
    lead: kind === 'new' ? `New task assigned: ${task.title}.` : kind === 'deadline_changed' ? 'Task deadline updated.' : 'Task reminder.',
    headline: kind === 'new' ? 'Your new task\\nis ready.' : kind === 'deadline_changed' ? 'Your task deadline\\nhas changed.' : kind === 'reminder_before' ? 'Your task is due\\ntomorrow.' : kind === 'reminder_day' ? 'Your task is due\\ntoday.' : 'Your task is\\noverdue.',
    body: `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#4b5563">${intro}</p><div>${emailLine('Task', title)}${emailLine(kind === 'new' ? 'Deadline' : 'Date', deadline)}${kind === 'new' ? '' : description}</div>`,
    ctaUrl: appUrl,
    ctaLabel: kind === 'new' ? 'Open Task' : 'Open the app',
    minimalTask: kind === 'new',
  };
}

export function decisionEmailHtml({ traineeName, task, decision, grade, feedback, appUrl }) {
  const approved = decision === 'approved';
  const result = approved ? `Approved${grade ? ` · Grade ${escapeHtml(grade)}` : ''}` : 'Returned for revision';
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
  const isSpeech = event.type === 'public_speaking_talk';
  const isSession = ['learning_session', 'workshop_other'].includes(event.type);
  const isEvent = !isAnnouncement && !isSpeech && !isSession;
  const itemLabel = isAnnouncement ? 'Announcement' : isSpeech ? 'Speech' : isSession ? 'Session' : 'Event';
  const intro = isAnnouncement
    ? 'A new announcement has been posted:'
    : isSpeech
      ? 'A new public speaking talk has been scheduled for you!'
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


export async function sendTemplateTestEmails({ to, categories }) {
  const recipient = String(to || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient)) throw new Error('Configure a valid Test Gmail Address first.');
  const transport = getTransporter();
  if (!transport) throw new Error('SMTP is not configured; test emails cannot be delivered.');
  const selected = new Set(Array.isArray(categories) ? categories : []);
  const all = selected.has('all');
  const wants = (key) => all || selected.has(key);
  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://fns-training.vercel.app';
  const task = { title: 'Sample test task', description: 'Safe sample details for template testing.', deadline: new Date(Date.now() + 7 * 86400000).toISOString() };
  const sampleEvent = (type, title) => ({ id: 0, type, title, starts_at: new Date(Date.now() + 86400000).toISOString(), message: 'Safe sample details for template testing.', location: type === 'professional_visit' ? 'Lahore, Pakistan' : null, venue: null, meeting_link: 'https://example.com/meeting', announcement_date: null, announcement_time: null });
  const messages = [];
  const smtp = smtpConfig();
  const add = (subject, template) => messages.push({ from: smtp.from || smtp.user, to: recipient, subject: `[TEST] ${subject}`, html: withPublicLogo(wrap(`[TEST] ${subject}`, template)) });
  if (wants('tasks')) {
    for (const kind of ['new', 'deadline_changed', 'reminder_before', 'reminder_day', 'overdue']) {
      add(`Task ${kind} template`, taskEmailHtml({ traineeName: 'Test Recipient', task, kind, appUrl }));
    }
    for (const decision of ['approved', 'rejected']) {
      add(`Task ${decision} template`, decisionEmailHtml({ traineeName: 'Test Recipient', task, decision, grade: decision === 'approved' ? 'A' : null, feedback: 'Sample feedback only.', appUrl }));
    }
  }
  if (wants('events')) add('Event template', eventEmailHtml({ traineeName: 'Test Recipient', event: sampleEvent('professional_visit', 'Sample test event'), appUrl }));
  if (wants('sessions')) {
    add('Session template', eventEmailHtml({ traineeName: 'Test Recipient', event: sampleEvent('learning_session', 'Sample test session'), appUrl }));
    add('Workshop template', eventEmailHtml({ traineeName: 'Test Recipient', event: sampleEvent('workshop_other', 'Sample test workshop'), appUrl }));
  }
  if (wants('debates')) add('Debate template', eventEmailHtml({ traineeName: 'Test Recipient', event: sampleEvent('public_speaking_talk', 'Sample test debate'), appUrl }));
  if (wants('announcements')) add('Announcement template', eventEmailHtml({ traineeName: 'Test Recipient', event: sampleEvent('announcement', 'Sample test announcement'), appUrl }));
  if (!messages.length) throw new Error('Select at least one category.');
  const templates = [];
  for (const message of messages) {
    await sendWithRetry(transport, message);
    templates.push(message.subject.replace(/^\[TEST\] /, ''));
  }
  return { sent: templates.length, templates };
}
