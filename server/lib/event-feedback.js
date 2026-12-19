import supabase from '../../api/db-client.js';
import { pktDateString } from './util.js';

const eligibleEvent = (event) => event?.type === 'professional_visit' && event.feedback_enabled === true;
const pktDayOffset = (date, days) => {
  const value = new Date(`${date}T12:00:00+05:00`);
  value.setUTCDate(value.getUTCDate() + days);
  return pktDateString(value);
};

export async function handleEventFeedback(req, res, actor) {
  try {
    if (!['trainee', 'admin'].includes(actor.role) || actor.is_deleted || (actor.role === 'trainee' && actor.enrollment_status !== 'active')) return res.status(403).json({ error: 'Active portal access required.' });
    const eventId = Number(req.query.eventId || req.body?.event_id);
    if (!Number.isInteger(eventId) || eventId <= 0) return res.status(400).json({ error: 'Choose a valid event.' });
    const { data: event, error: eventError } = await supabase.from('events').select('id,type,title,starts_at,feedback_enabled,approval_status').eq('id', eventId).maybeSingle();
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
