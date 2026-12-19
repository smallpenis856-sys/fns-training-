import supabase from './db-client.js';
import { applyCors, handleOptions, pktDateString } from '../server/lib/util.js';
import { getActor } from '../server/lib/auth.js';

const eligibleEvent = (event) => event?.type === 'professional_visit' && event.feedback_enabled === true;
const pktDayOffset = (date, days) => {
  const value = new Date(`${date}T12:00:00+05:00`);
  value.setUTCDate(value.getUTCDate() + days);
  return pktDateString(value);
};

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;
  try {
    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    if (!['trainee', 'admin'].includes(actor.role) || actor.is_deleted || (actor.role === 'trainee' && actor.enrollment_status !== 'active')) return res.status(403).json({ error: 'Active portal access required.' });

    if (req.method === 'GET' && req.query.pending === 'true') {
      if (actor.role !== 'trainee') return res.status(403).json({ error: 'Trainee access required.' });
      if (!actor.is_lahore) return res.status(200).json({ events: [] });
      const { data: events, error } = await supabase.from('events').select('id,title,starts_at,recipient_ids')
        .eq('type', 'professional_visit').eq('feedback_enabled', true).eq('approval_status', 'approved');
      if (error) throw error;
      const today = pktDateString(new Date());
      const eligible = (events || []).filter((event) => pktDayOffset(pktDateString(new Date(event.starts_at)), 1) <= today
        && (!actor.created_at || pktDateString(new Date(actor.created_at)) <= pktDateString(new Date(event.starts_at))));
      if (!eligible.length) return res.status(200).json({ events: [] });
      const ids = eligible.map((event) => event.id);
      const { data: submitted, error: submittedError } = await supabase.from('event_feedback').select('event_id').eq('trainee_id', actor.id).in('event_id', ids);
      if (submittedError) throw submittedError;
      const done = new Set((submitted || []).map((row) => row.event_id));
      return res.status(200).json({ events: eligible.filter((event) => !done.has(event.id)).map((event) => ({ id: event.id, title: event.title, event_date: event.starts_at })) });
    }

    const eventId = Number(req.query.eventId || req.body?.event_id);
    if (!Number.isInteger(eventId) || eventId <= 0) return res.status(400).json({ error: 'Choose a valid event.' });
    const { data: event, error: eventError } = await supabase.from('events').select('id,type,title,starts_at,recipient_ids,feedback_enabled,approval_status').eq('id', eventId).maybeSingle();
    if (eventError) throw eventError;
    if (!eligibleEvent(event) || event.approval_status !== 'approved') return res.status(404).json({ error: 'Feedback is unavailable for this event.' });

    if (req.method === 'GET') {
      const { data: rows, error } = await supabase.from('event_feedback').select('id,trainee_id,attended,comment,created_at').eq('event_id', eventId).order('created_at', { ascending: false });
      if (error) throw error;
      const profileIds = [...new Set((rows || []).map((row) => row.trainee_id))];
      const { data: names, error: namesError } = profileIds.length
        ? await supabase.from('profiles').select('id,full_name').in('id', profileIds)
        : { data: [], error: null };
      if (namesError) throw namesError;
      const nameById = new Map((names || []).map((profile) => [profile.id, profile.full_name || 'Trainee']));
      return res.status(200).json({ comments: (rows || []).map(({ id, trainee_id, attended, comment, created_at }) => ({ id, trainee_name: nameById.get(trainee_id) || 'Trainee', attended, comment, created_at })) });
    }

    if (req.method === 'POST') {
      if (actor.role !== 'trainee') return res.status(403).json({ error: 'Trainee access required.' });
      if (!actor.is_lahore) return res.status(403).json({ error: 'Feedback is only available to Lahore-based trainees.' });
      const now = pktDateString(new Date());
      const eventDay = pktDateString(new Date(event.starts_at));
      if (pktDayOffset(eventDay, 1) > now) return res.status(409).json({ error: 'Feedback opens the day after the event in Pakistan time.' });
      if (actor.created_at && pktDateString(new Date(actor.created_at)) > eventDay) return res.status(403).json({ error: 'You joined after this event.' });
      const comment = String(req.body?.comment || '').trim();
      if (!comment) return res.status(400).json({ error: 'Please enter a comment.' });
      if (comment.length > 5000) return res.status(400).json({ error: 'Comment must be 5,000 characters or fewer.' });
      const { data: saved, error } = await supabase.from('event_feedback').insert({ event_id: eventId, trainee_id: actor.id, attended: req.body?.attended !== false, comment }).select('id,attended,comment,created_at').single();
      if (error?.code === '23505') return res.status(409).json({ error: 'You have already submitted feedback for this event.' });
      if (error) throw error;
      return res.status(201).json({ feedback: { ...saved, trainee_name: actor.full_name || 'Trainee' } });
    }
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (error) {
    console.error('event feedback error', error);
    return res.status(500).json({ error: 'Could not process event feedback.' });
  }
}
