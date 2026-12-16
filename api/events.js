// Events, announcements and attendance marking (Admin Officer marks attendance).
import supabase from './db-client.js';
import { applyCors, formatPkt, handleOptions, BUCKET_TASKS, pktDateString } from '../server/lib/util.js';
import { getActor, logActivity, requireAdmin } from '../server/lib/auth.js';
import { recomputeEventPoints } from '../server/lib/points.js';
import { eventEmailHtml, sendEmail } from '../server/lib/email.js';
import { createEventImageUploadTarget, getEventImageViewUrl } from '../server/lib/upload.js';

function validAnnouncementDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime());
}

function validAnnouncementTime(value) {
  return /^\d{2}:\d{2}$/.test(value) && Number(value.slice(0, 2)) < 24 && Number(value.slice(3, 5)) < 60;
}

function announcementStartsAt(date, time, fallback) {
  if (!date && !time) return fallback || new Date().toISOString();
  const datePart = date || pktDateString(new Date());
  const timePart = time || '00:00';
  return new Date(`${datePart}T${timePart}:00+05:00`).toISOString();
}

export const EVENT_TYPES = [
  'learning_session',
  'public_speaking_talk',
  'professional_visit',
  'workshop_other',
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
          events: (events || []).filter((e) => !e.recipient_ids || e.recipient_ids.includes(actor.id)).map((e) => ({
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
        .eq('enrollment_status', 'active')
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

      if (req.query.action === 'image-upload-target') {
        const target = await createEventImageUploadTarget(body);
        return res.status(200).json(target);
      }
      if (req.query.action === 'image-view-url') {
        const url = String(body.publicUrl || '');
        const marker = '/storage/v1/object/public/task-files/event-images/';
        if (!url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL || '') || !url.includes(marker)) return res.status(400).json({ error: 'Invalid event image.' });
        return res.status(200).json({ url: await getEventImageViewUrl(url) });
      }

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
      const announcementDate = type === 'announcement' && body.announcementDate ? String(body.announcementDate).trim() : null;
      const announcementTime = type === 'announcement' && body.announcementTime ? String(body.announcementTime).trim() : null;
      if (announcementDate && !validAnnouncementDate(announcementDate)) return res.status(400).json({ error: 'Enter a valid announcement date.' });
      if (announcementTime && !validAnnouncementTime(announcementTime)) return res.status(400).json({ error: 'Enter a valid announcement time.' });
      const startsAt = type === 'announcement'
        ? announcementStartsAt(announcementDate, announcementTime, body.startsAt ? new Date(body.startsAt).toISOString() : null)
        : body.startsAt ? new Date(body.startsAt).toISOString() : null;
      const imageUrl = String(body.imageUrl || '').trim();
      const recipientIds = Array.isArray(body.recipientIds) ? [...new Set(body.recipientIds.filter((id) => typeof id === 'string' && id))] : [];
      if (recipientIds.length > 1) return res.status(400).json({ error: 'Choose All Trainees or one individual trainee.' });
      if (recipientIds.length) {
        const { data: recipient } = await supabase.from('profiles').select('id').eq('id', recipientIds[0]).eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active').maybeSingle();
        if (!recipient) return res.status(400).json({ error: 'The selected trainee is unavailable.' });
      }
      if (!title) return res.status(400).json({ error: 'Please give the event a title.' });
      if (!startsAt) return res.status(400).json({ error: 'Please choose the date and time.' });
      if (type === 'professional_visit' && !imageUrl) return res.status(400).json({ error: 'An event picture is required.' });
      if (imageUrl) {
        const marker = '/storage/v1/object/public/task-files/event-images/';
        if (!imageUrl.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL || '') || !imageUrl.includes(marker)) return res.status(400).json({ error: 'Please upload a valid event image.' });
        const imagePath = decodeURIComponent(imageUrl.split(marker)[1].split('?')[0]);
        const { data: image, error: imageError } = await supabase.storage.from(BUCKET_TASKS).download(`event-images/${imagePath}`);
        if (imageError || !image || !image.type?.startsWith('image/')) return res.status(400).json({ error: 'Event picture upload is missing or invalid.' });
      }

      const { data: activeRecipients } = await supabase
        .from('profiles')
        .select('id,full_name,real_email')
        .eq('role', 'trainee')
        .eq('is_deleted', false)
        .eq('enrollment_status', 'active');
      const targetIds = recipientIds.length ? recipientIds : (activeRecipients || []).map((trainee) => trainee.id);
      const { data: event, error } = await supabase
        .from('events')
        .insert({ type, title, starts_at: startsAt, announcement_date: announcementDate, announcement_time: announcementTime, message, image_url: imageUrl || null, location: String(body.location || '').trim() || null, recipient_ids: targetIds, is_pinned: type === 'announcement' && Boolean(body.isPinned) })
        .select()
        .single();
      if (error) throw error;

      const recipients = (activeRecipients || []).filter((trainee) => event.recipient_ids?.includes(trainee.id));
      for (const t of recipients) {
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
      const type = EVENT_TYPES.includes(body.type) ? body.type : existing.type;
      const announcementDate = type === 'announcement'
        ? body.announcementDate !== undefined ? String(body.announcementDate || '').trim() || null : existing.announcement_date || null
        : null;
      const announcementTime = type === 'announcement'
        ? body.announcementTime !== undefined ? String(body.announcementTime || '').trim() || null : existing.announcement_time || null
        : null;
      if (announcementDate && !validAnnouncementDate(announcementDate)) return res.status(400).json({ error: 'Enter a valid announcement date.' });
      if (announcementTime && !validAnnouncementTime(announcementTime)) return res.status(400).json({ error: 'Enter a valid announcement time.' });
      const startsAt = type === 'announcement'
        ? announcementStartsAt(announcementDate, announcementTime, body.startsAt ? new Date(body.startsAt).toISOString() : existing.starts_at)
        : body.startsAt ? new Date(body.startsAt).toISOString() : existing.starts_at;
      await supabase
        .from('events')
        .update({ title, message, starts_at: startsAt, type, announcement_date: announcementDate, announcement_time: announcementTime, location: String(body.location ?? existing.location ?? '').trim() || null, image_url: String(body.imageUrl ?? existing.image_url ?? '').trim() || null, is_pinned: type === 'announcement' ? body.isPinned === undefined ? Boolean(existing.is_pinned) : Boolean(body.isPinned) : false, recipient_ids: Array.isArray(body.recipientIds) ? body.recipientIds : existing.recipient_ids })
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
