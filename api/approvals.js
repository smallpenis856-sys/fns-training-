import supabase from './db-client.js';
import { applyCors, handleOptions, authEmailFor, normalizeUsername, isValidUsername, isValidEmail } from '../server/lib/util.js';
import { requireAdmin } from '../server/lib/auth.js';
import { sendEmail, retryEmail, taskEmailHtml, eventEmailHtml } from '../server/lib/email.js';

const appUrl = () => process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://fns-training.vercel.app';
const TABLES = { task: 'tasks', event: 'events' };

async function getPendingCount() {
  const [{ count: tasks }, { count: events }] = await Promise.all([
    supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('approval_status', 'pending_approval'),
    supabase.from('events').select('id', { count: 'exact', head: true }).eq('approval_status', 'pending_approval'),
  ]);
  return (tasks || 0) + (events || 0);
}

async function publishApproved(type, item, { force = false } = {}) {
  if (!force && !item.send_email_on_publish) return;
  const table = type === 'task' ? 'tasks' : 'events';
  let ids = [];
  if (type === 'task') {
    const { data: assignments } = await supabase.from('task_assignments').select('trainee_id').eq('task_id', item.id);
    ids = [...new Set((assignments || []).map((assignment) => assignment.trainee_id))];
  } else {
    ids = Array.isArray(item.recipient_ids) ? item.recipient_ids : [];
  }
  if (!ids.length) return;
  let profilesQuery = supabase.from('profiles').select('id,full_name,real_email,is_lahore').in('id', ids).eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active').eq('is_hidden', false);
  if (type === 'event' && item.type === 'professional_visit') profilesQuery = profilesQuery.eq('is_lahore', true);
  const { data: profiles } = await profilesQuery;
  let emailCount = 0;
  let failed = false;
  for (const profile of profiles || []) {
    if (!profile.real_email) continue;
    const isTask = type === 'task';
    let result = await sendEmail({
      to: profile.real_email,
      subject: isTask ? `New task: ${item.title}` : item.type === 'announcement' ? `Announcement: ${item.title}` : `Upcoming event: ${item.title}`,
      html: isTask
        ? taskEmailHtml({ traineeName: (profile.full_name || 'Trainee').split(' ')[0], task: item, kind: 'new', appUrl: appUrl() })
        : eventEmailHtml({ traineeName: (profile.full_name || 'Trainee').split(' ')[0], event: item, appUrl: appUrl() }),
      dedupeKey: `content-email:${type}:${item.id}:${profile.id}`,
      category: isTask ? 'new_task' : 'event',
      traineeId: profile.id,
    });
    if (result.skipped) {
      const { data: previous } = await supabase.from('email_log').select('id,status').eq('dedupe_key', `content-email:${type}:${item.id}:${profile.id}`).maybeSingle();
      if (previous?.status === 'failed') result = await retryEmail(previous.id);
    }
    emailCount += 1;
    if (result.failed) failed = true;
  }
  if (emailCount > 0 && !failed) {
    await supabase.from(table).update({ email_sent_at: new Date().toISOString() }).eq('id', item.id).eq('approval_status', 'approved').is('email_sent_at', null);
  }
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;
  try {
    const actor = await requireAdmin(req, res);
    if (!actor) return;
    const action = req.query.action;
    if (req.method === 'GET' && req.query.count === 'true') return res.status(200).json({ count: await getPendingCount() });

    if (req.method === 'GET' && action === 'officers') {
      const { data: officers, error } = await supabase.from('profiles').select('id,full_name,username,officer_slot').eq('role', 'admin').eq('is_deleted', false).order('full_name');
      if (error) throw error;
      return res.status(200).json({ officers: officers || [] });
    }

    if (req.method === 'POST' && action === 'officer-account') {
      const body = req.body || {};
      const fullName = String(body.full_name || '').trim();
      const username = normalizeUsername(body.username);
      const password = String(body.password || '');
      const realEmail = String(body.real_email || '').trim().toLowerCase();
      if (!fullName || !isValidUsername(username) || password.length < 8 || (realEmail && !isValidEmail(realEmail))) return res.status(400).json({ error: 'Provide a name, valid username, optional valid email, and password of at least 8 characters.' });
      const { data: taken } = await supabase.from('profiles').select('id').eq('username', username).maybeSingle();
      if (taken) return res.status(409).json({ error: 'That username is already in use.' });
      const authEmail = authEmailFor(username);
      const { data: created, error: createError } = await supabase.auth.admin.createUser({ email: authEmail, password, email_confirm: true });
      if (createError || !created?.user) throw createError || new Error('Could not create Admin Officer login.');
      const { error: profileError } = await supabase.from('profiles').insert({ id: created.user.id, role: 'admin', username, auth_email: authEmail, real_email: realEmail, full_name: fullName, officer_slot: null });
      if (profileError) { await supabase.auth.admin.deleteUser(created.user.id); throw profileError; }
      return res.status(201).json({ ok: true });
    }

    if (req.method === 'POST' && action === 'officers') {
      const firstId = String(req.body?.officer1Id || '');
      const secondId = String(req.body?.officer2Id || '');
      if (!firstId || !secondId || firstId === secondId) return res.status(400).json({ error: 'Choose two different Admin Officer accounts.' });
      if (await getPendingCount()) return res.status(409).json({ error: 'Finish or reject pending items before changing the designated officers.' });
      const { data: valid } = await supabase.from('profiles').select('id').eq('role', 'admin').eq('is_deleted', false).in('id', [firstId, secondId]);
      if ((valid || []).length !== 2) return res.status(400).json({ error: 'Both selections must be active Admin Officer accounts.' });
      await supabase.from('profiles').update({ officer_slot: null }).eq('role', 'admin');
      const [{ error: firstError }, { error: secondError }] = await Promise.all([
        supabase.from('profiles').update({ officer_slot: 1 }).eq('id', firstId),
        supabase.from('profiles').update({ officer_slot: 2 }).eq('id', secondId),
      ]);
      if (firstError || secondError) throw firstError || secondError;
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'GET') {
      const [{ data: tasks, error: taskError }, { data: events, error: eventError }] = await Promise.all([
        supabase.from('tasks').select('*').in('approval_status', ['pending_approval', 'rejected']).order('created_at', { ascending: false }),
        supabase.from('events').select('*').in('approval_status', ['pending_approval', 'rejected']).order('created_at', { ascending: false }),
      ]);
      if (taskError || eventError) throw taskError || eventError;
      const taskIds = (tasks || []).map((item) => item.id);
      const eventIds = (events || []).map((item) => item.id);
      const [{ data: taskFiles }, { data: assignments }, { data: profiles }] = await Promise.all([
        taskIds.length ? supabase.from('task_files').select('*').in('task_id', taskIds) : Promise.resolve({ data: [] }),
        taskIds.length ? supabase.from('task_assignments').select('task_id,trainee_id').in('task_id', taskIds) : Promise.resolve({ data: [] }),
        supabase.from('profiles').select('id,full_name,username,officer_slot,role,enrollment_status'),
      ]);
      const profilesById = new Map((profiles || []).map((profile) => [profile.id, profile]));
      const content = [
        ...(tasks || []).map((item) => {
          const recipients = (assignments || []).filter((assignment) => assignment.task_id === item.id).map((assignment) => assignment.trainee_id);
          return { ...item, content_type: 'task', creator_name: profilesById.get(item.created_by)?.full_name || 'Admin Officer', recipient_names: recipients.map((id) => profilesById.get(id)?.full_name || 'Trainee'), attachments: (taskFiles || []).filter((file) => file.task_id === item.id) };
        }),
        ...(events || []).map((item) => ({ ...item, content_type: item.type === 'announcement' ? 'announcement' : item.type === 'learning_session' || item.type === 'workshop_other' ? 'session' : item.type === 'public_speaking_talk' ? 'debate' : 'event', creator_name: profilesById.get(item.created_by)?.full_name || 'Admin Officer', recipient_names: (item.recipient_ids || []).map((id) => profilesById.get(id)?.full_name || 'Trainee'), attachments: item.image_url ? [{ file_name: 'Event image', storage_path: item.image_url }] : [] })),
      ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      return res.status(200).json({ items: content, profiles: profiles || [], pendingCount: await getPendingCount() });
    }

    if (req.method === 'POST' && req.body?.action === 'send-email') {
      const type = req.body.contentType === 'task' ? 'task' : 'event';
      const table = TABLES[type];
      const id = Number(req.body.id);
      if (!id) return res.status(400).json({ error: 'Invalid content item.' });
      const { data: item } = await supabase.from(table).select('*').eq('id', id).maybeSingle();
      if (!item) return res.status(404).json({ error: 'Content not found.' });
      if (item.approval_status !== 'approved') return res.status(409).json({ error: 'Only approved items can be emailed.' });
      if (item.email_sent_at) return res.status(409).json({ error: 'Email has already been sent for this item.' });
      await publishApproved(type, item, { force: true });
      const { data: updated } = await supabase.from(table).select('email_sent_at').eq('id', id).maybeSingle();
      if (!updated?.email_sent_at) return res.status(502).json({ error: 'No trainee email was sent; check recipient email addresses and the email outbox.' });
      return res.status(200).json({ ok: true, email_sent_at: updated.email_sent_at });
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const type = body.contentType === 'task' ? 'task' : 'event';
      const table = TABLES[type];
      const id = Number(body.id);
      const decision = body.decision;
      const comment = String(body.comment || '').trim();
      if (!id || !['approved', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Invalid approval decision.' });
      if (decision === 'rejected' && !comment) return res.status(400).json({ error: 'A rejection reason is required.' });
      const slot = actor.officer_slot;
      if (![1, 2].includes(slot)) return res.status(403).json({ error: 'Only designated Admin Officers can review content.' });
      const { data: item } = await supabase.from(table).select('*').eq('id', id).maybeSingle();
      if (!item) return res.status(404).json({ error: 'Content not found.' });
      if (item.approval_status !== 'pending_approval') return res.status(409).json({ error: 'This item is not awaiting approval.' });
      if (item[`officer_${slot}_id`] !== actor.id) return res.status(403).json({ error: 'You are not assigned to this approval slot.' });
      if (item[`officer_${slot}_status`] !== 'pending') return res.status(409).json({ error: 'You have already reviewed this item.' });
      const reviewedAt = new Date().toISOString();
      const otherSlot = slot === 1 ? 2 : 1;
      const rejection = decision === 'rejected';
      const finalApproval = decision === 'approved' && item[`officer_${otherSlot}_status`] === 'approved';
      const update = {
        [`officer_${slot}_status`]: decision,
        [`officer_${slot}_comment`]: comment || null,
        [`officer_${slot}_reviewed_at`]: reviewedAt,
        approval_status: rejection ? 'rejected' : finalApproval ? 'approved' : 'pending_approval',
        ...(rejection ? { rejection_reason: comment, rejected_by_name: `${actor.full_name} · Admin Officer ${slot}` } : {}),
        updated_at: reviewedAt,
      };
      const { data: updated, error } = await supabase.from(table).update(update).eq('id', id).eq('approval_status', 'pending_approval').select('*').maybeSingle();
      if (error) throw error;
      if (!updated) return res.status(409).json({ error: 'This item was already reviewed.' });
      if (finalApproval) await publishApproved(type, updated);
      return res.status(200).json({ item: updated, approved: finalApproval, rejected: rejection });
    }
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (error) {
    console.error('approval workflow error', error);
    return res.status(500).json({ error: error.message || 'Approval request failed.' });
  }
}
