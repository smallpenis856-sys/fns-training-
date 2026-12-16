import supabase from './db-client.js';
import { applyCors, handleOptions } from '../server/lib/util.js';
import { getActor } from '../server/lib/auth.js';

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;
  try {
    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });

    if (req.method === 'POST') {
      if (actor.role !== 'trainee') return res.status(403).json({ error: 'Only trainees can submit an RSVP.' });
      const body = req.body || {};
      const eventId = Number(body.eventId);
      const status = body.status;
      if (!Number.isInteger(eventId) || !['going', 'not_going'].includes(status)) return res.status(400).json({ error: 'Choose Going or Not Going.' });
      const [{ data: profile }, { data: event }] = await Promise.all([
        supabase.from('profiles').select('id').eq('id', actor.id).eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active').maybeSingle(),
        supabase.from('events').select('id,type,recipient_ids').eq('id', eventId).maybeSingle(),
      ]);
      if (!profile || !event || event.type !== 'professional_visit' || (event.recipient_ids && !event.recipient_ids.includes(actor.id))) return res.status(404).json({ error: 'This event is unavailable for RSVP.' });
      const { data, error } = await supabase.from('event_rsvps').upsert({ event_id: eventId, trainee_id: actor.id, status, updated_at: new Date().toISOString() }, { onConflict: 'event_id,trainee_id' }).select('status').single();
      if (error) throw error;
      return res.status(200).json({ rsvp: data.status });
    }

    if (req.method === 'GET') {
      if (actor.role !== 'admin') return res.status(403).json({ error: 'Admin access is required.' });
      const [{ data: rsvps, error }, { data: trainees, error: traineeError }] = await Promise.all([
        supabase.from('event_rsvps').select('id,event_id,trainee_id,status,updated_at'),
        supabase.from('profiles').select('id,full_name,username,roll_number').eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active').order('full_name'),
      ]);
      if (error) throw error;
      if (traineeError) throw traineeError;
      const profileById = new Map((trainees || []).map((row) => [row.id, row]));
      const enriched = (rsvps || []).filter((row) => profileById.has(row.trainee_id)).map((row) => ({ ...row, full_name: profileById.get(row.trainee_id).full_name, roll_number: profileById.get(row.trainee_id).roll_number }));
      return res.status(200).json({ rsvps: enriched, trainees: trainees || [], activeTraineeCount: (trainees || []).length });
    }

    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (error) {
    console.error('Event RSVP error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Could not process RSVP.' });
  }
}
