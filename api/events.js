// Events, announcements and attendance marking (Admin Officer marks attendance).
import supabase from './db-client.js';
import { applyCors, formatPkt, handleOptions } from '../server/lib/util.js';
import { getActor, logActivity, requireAdmin } from '../server/lib/auth.js';
import { recomputeEventPoints } from '../server/lib/points.js';
import { eventEmailHtml, sendEmail } from '../server/lib/email.js';

export const EVENT_TYPES = [
  'learning_session',
  'public_speaking_talk',
  'professional_visit',
  'announcement',
];

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    const isAdmin = actor.role === 'admin';

    if (req.method === 'GET') {
      const { data: events } = await supabase
        .from('events')
        .select('*')
        .order('starts_at', { ascending: true });
      if (!isAdmin) {
        const ids = (events || []).map((e) => e.id);
        const { data: mine } = ids.length
          ? await supabase
              .from('attendance')
              .select('event_id,status')
              .eq('trainee_id', actor.id)
              .in('event_id', ids)
          : { data: [] };
        return res.status(200).json({
          events: (events || []).map((e) => ({
            ...e,
            my_attendance: (mine || []).find((m) => m.event_id === e.id)?.status || null,
          })),
        });
      }

      const ids = (events || []).map((e) => e.id);
      const { data: attendance } = ids.length
        ? await supabase.from('attendance').select('*').in('event_id', ids)
        : { data: [] };
      const { data: trainees } = await supabase
        .from('profiles')
        .select('id,full_name,username')
        .eq('role', 'trainee')
        .eq('is_deleted', false)
        .order('full_name');
      return res.status(200).json({
        events: (events || []).map((e) => ({
          ...e,
          attendance: (attendance || []).filter((a) => a.event_id === e.id),
        })),
        trainees: trainees || [],
      });
    }

    if (req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const body = req.body || {};

      if (req.query.action === 'attendance') {
        const eventId = Number(body.eventId);
        const records = Array.isArray(body.records) ? body.records : [];
        const { data: event } = await supabase
          .from('events')
          .select('*')
          .eq('id', eventId)
          .maybeSingle();
        if (!event) return res.status(404).json({ error: 'Event not found.' });
        if (event.type === 'announcement') {
          return res.status(400).json({ error: 'Announcements do not have attendance.' });
        }
        for (const record of records) {
          const traineeId = record.trainee_id;
          const status = record.status === 'present' ? 'present' : 'absent';
          const { data: existing } = await supabase
            .from('attendance')
            .select('id')
            .eq('event_id', eventId)
            .eq('trainee_id', traineeId)
            .maybeSingle();
          if (existing) {
            await supabase
              .from('attendance')
              .update({ status, marked_at: new Date().toISOString() })
              .eq('id', existing.id);
          } else {
            await supabase
              .from('attendance')
              .insert({ event_id: eventId, trainee_id: traineeId, status });
          }
          await recomputeEventPoints(eventId, traineeId);
        }
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'attendance_saved',
          detail: `Saved attendance for "${event.title}" (${records.length} trainee(s))`,
        });
        return res.status(200).json({ ok: true });
      }

      const type = EVENT_TYPES.includes(body.type) ? body.type : 'learning_session';
      const title = String(body.title || '').trim();
      const message = String(body.message || '').trim();
      const startsAt = body.startsAt ? new Date(body.startsAt).toISOString() : null;
      if (!title) return res.status(400).json({ error: 'Please give the event a title.' });
      if (!startsAt) return res.status(400).json({ error: 'Please choose the date and time.' });

      const { data: event, error } = await supabase
        .from('events')
        .insert({ type, title, starts_at: startsAt, message })
        .select()
        .single();
      if (error) throw error;

      const { data: trainees } = await supabase
        .from('profiles')
        .select('id,full_name,real_email')
        .eq('role', 'trainee')
        .eq('is_deleted', false);
      for (const t of trainees || []) {
        if (!t.real_email) continue;
        await sendEmail({
          to: t.real_email,
          subject:
            type === 'announcement' ? `Announcement: ${title}` : `Upcoming event: ${title}`,
          html: eventEmailHtml({ traineeName: t.full_name.split(' ')[0], event }),
          dedupeKey: `event:${event.id}:${t.id}`,
          category: 'event',
          traineeId: t.id,
        });
      }

      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'event_created',
        detail: `Created ${type.replace(/_/g, ' ')} "${title}" on ${formatPkt(startsAt)}`,
      });
      return res.status(201).json({ event });
    }

    if (req.method === 'PUT') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const body = req.body || {};
      const id = Number(body.id);
      const { data: existing } = await supabase.from('events').select('*').eq('id', id).maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Event not found.' });
      const title = String(body.title ?? existing.title).trim();
      const message = String(body.message ?? existing.message ?? '').trim();
      const startsAt = body.startsAt ? new Date(body.startsAt).toISOString() : existing.starts_at;
      const type = EVENT_TYPES.includes(body.type) ? body.type : existing.type;
      await supabase
        .from('events')
        .update({ title, message, starts_at: startsAt, type })
        .eq('id', id);
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const id = Number(req.body?.id || req.query.id);
      const { data: existing } = await supabase.from('events').select('*').eq('id', id).maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Event not found.' });
      await supabase.from('attendance').delete().eq('event_id', id);
      await supabase.from('points_ledger').delete().eq('source_type', 'attendance').eq('event_id', id);
      await supabase.from('events').delete().eq('id', id);
      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'event_deleted',
        detail: `Deleted event "${existing.title}"`,
      });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('events error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
