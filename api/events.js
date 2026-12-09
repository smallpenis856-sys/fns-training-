// Events, announcements and attendance marking (Admin Officer marks attendance).
import supabase from './db-client.js';
import { applyCors, formatPkt, handleOptions } from '../server/lib/util.js';
import { getActor, logActivity, requireAdmin } from '../server/lib/auth.js';
import { recomputeEventPoints } from '../server/lib/points.js';
import { eventEmailHtml, sendEmail } from '../server/lib/email.js';

export const EVENT_TYPES = [
  'online_session',
  'learning_session',
  'public_speaking_talk',
  'professional_visit',
  'in_person_workshop',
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
        const [{ data: mine }, { data: myNotices }] = ids.length
          ? await Promise.all([
              supabase
                .from('attendance')
                .select('event_id,status')
                .eq('trainee_id', actor.id)
                .in('event_id', ids),
              supabase
                .from('event_absence_notices')
                .select('event_id,reason,submitted_at')
                .eq('trainee_id', actor.id)
                .in('event_id', ids),
            ])
          : [{ data: [] }, { data: [] }];
        return res.status(200).json({
          events: (events || []).map((e) => {
            const absenceNotice = (myNotices || []).find((notice) => notice.event_id === e.id);
            return {
              ...e,
              my_attendance: (mine || []).find((m) => m.event_id === e.id)?.status || null,
              my_absence_notice: absenceNotice
                ? { reason: absenceNotice.reason, submitted_at: absenceNotice.submitted_at }
                : null,
            };
          }),
        });
      }

      const ids = (events || []).map((e) => e.id);
      const [{ data: attendance }, { data: absenceNotices }, { data: trainees }] = await Promise.all([
        ids.length
          ? supabase.from('attendance').select('*').in('event_id', ids)
          : Promise.resolve({ data: [] }),
        ids.length
          ? supabase
              .from('event_absence_notices')
              .select('event_id,trainee_id,reason,submitted_at')
              .in('event_id', ids)
          : Promise.resolve({ data: [] }),
        supabase
          .from('profiles')
          .select('id,full_name,username')
          .eq('role', 'trainee')
          .eq('is_deleted', false)
          .order('full_name'),
      ]);
      return res.status(200).json({
        events: (events || []).map((e) => ({
          ...e,
          attendance: (attendance || []).filter((a) => a.event_id === e.id),
          absence_notices: (absenceNotices || [])
            .filter((notice) => notice.event_id === e.id)
            .map((notice) => ({
              trainee_id: notice.trainee_id,
              trainee_name: (trainees || []).find((t) => t.id === notice.trainee_id)?.full_name || 'Trainee',
              reason: notice.reason,
              submitted_at: notice.submitted_at,
            })),
        })),
        trainees: trainees || [],
      });
    }

    if (req.method === 'POST') {
      const body = req.body || {};

      if (req.query.action === 'absence-notice') {
        if (isAdmin) return res.status(403).json({ error: 'Only trainees can submit an absence note.' });
        const eventId = Number(body.eventId);
        const reason = String(body.reason || '').trim().slice(0, 180);
        if (!reason) return res.status(400).json({ error: 'Please enter a one-line reason.' });
        const { data: event } = await supabase.from('events').select('*').eq('id', eventId).maybeSingle();
        if (!event) return res.status(404).json({ error: 'Event not found.' });
        if (event.type === 'announcement') {
          return res.status(400).json({ error: 'Announcements do not have attendance or absence notes.' });
        }
        const submittedAt = new Date().toISOString();
        const { data: notice, error } = await supabase
          .from('event_absence_notices')
          .upsert(
            { event_id: eventId, trainee_id: actor.id, reason, submitted_at: submittedAt },
            { onConflict: 'event_id,trainee_id' }
          )
          .select('event_id,reason,submitted_at')
          .single();
        if (error) throw error;
        await logActivity({
          actorId: actor.id,
          actorName: actor.full_name,
          action: 'event_absence_notice',
          detail: `Sent an absence note for "${event.title}"`,
        });
        return res.status(200).json({ notice });
      }

      const admin = await requireAdmin(req, res);
      if (!admin) return;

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

      const type = EVENT_TYPES.includes(body.type) ? body.type : 'online_session';
      const title = String(body.title || '').trim();
      const message = String(body.message || '').trim();
      const meetingLink = String(body.meetingLink || '').trim() || null;
      const recordingLink = String(body.recordingLink || '').trim() || null;
      const venue = String(body.venue || '').trim() || null;
      const mapLink = String(body.mapLink || '').trim() || null;
      const startsAt = body.startsAt ? new Date(body.startsAt).toISOString() : null;
      const validUrl = (value) => {
        if (!value) return true;
        try {
          return ['http:', 'https:'].includes(new URL(value).protocol);
        } catch {
          return false;
        }
      };
      if (!title) return res.status(400).json({ error: 'Please give the event a title.' });
      if (!startsAt) return res.status(400).json({ error: 'Please choose the date and time.' });
      if (['online_session', 'learning_session'].includes(type) && !meetingLink) {
        return res.status(400).json({ error: 'Please add the Google Meet link.' });
      }
      if (['professional_visit', 'in_person_workshop'].includes(type) && !venue) {
        return res.status(400).json({ error: 'Please add the venue or location.' });
      }
      if (![meetingLink, recordingLink, mapLink].every(validUrl)) {
        return res.status(400).json({ error: 'Meeting, recording and Maps links must be valid http(s) URLs.' });
      }

      const { data: event, error } = await supabase
        .from('events')
        .insert({
          type,
          title,
          starts_at: startsAt,
          message,
          meeting_link: meetingLink,
          recording_link: recordingLink,
          venue,
          map_link: mapLink,
        })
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
