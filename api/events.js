// Events, announcements and attendance marking (Admin Officer marks attendance).
import supabase from './db-client.js';
import { applyCors, formatPkt, handleOptions, BUCKET_TASKS, pktDateString } from '../server/lib/util.js';
import { getActor, logActivity, requireAdmin } from '../server/lib/auth.js';
import { recomputeEventPoints } from '../server/lib/points.js';
import { createEventImageUploadTarget, getEventImageViewUrl } from '../server/lib/upload.js';
import { approvalFields, sendPublishedContentEmails } from '../server/lib/approval.js';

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

    if (req.method === 'POST' && req.query.action === 'rsvp') {
      if (actor.role !== 'trainee') return res.status(403).json({ error: 'Only trainees can submit an RSVP.' });
      const body = req.body || {};
      const eventId = Number(body.eventId);
      const status = body.status;
      if (!Number.isInteger(eventId) || !['going', 'not_going'].includes(status)) return res.status(400).json({ error: 'Choose Going or Not Going.' });
      const { data: profile } = await supabase.from('profiles').select('id').eq('id', actor.id).eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active').eq('is_hidden', false).maybeSingle();
      const { data: event } = await supabase.from('events').select('id,type,starts_at,recipient_ids').eq('id', eventId).maybeSingle();
      if (!profile || !event || event.type !== 'professional_visit' || new Date(event.starts_at).getTime() <= Date.now() || (event.recipient_ids && !event.recipient_ids.includes(actor.id))) return res.status(404).json({ error: 'This event is unavailable for RSVP.' });
      const { data: saved, error } = await supabase.from('event_rsvps').upsert({ event_id: eventId, trainee_id: actor.id, status, updated_at: new Date().toISOString() }, { onConflict: 'event_id,trainee_id' }).select('status').single();
      if (error) throw error;
      return res.status(200).json({ rsvp: saved.status });
    }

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
          events: (events || []).filter((e) => e.approval_status === 'approved' && (!e.recipient_ids || e.recipient_ids.includes(actor.id))).map((e) => ({
            ...e,
            my_attendance: (mine || []).find((m) => m.event_id === e.id)?.status || null,
          })),
        });
      }

      const ids = (events || []).map((e) => e.id);
      const [{ data: attendance }, { data: rsvps }, { data: eventScores }, { data: sessionScores }, { data: speechScores }] = await Promise.all([
        ids.length ? supabase.from('attendance').select('*').in('event_id', ids) : Promise.resolve({ data: [] }),
        ids.length ? supabase.from('event_rsvps').select('*').in('event_id', ids) : Promise.resolve({ data: [] }),
        ids.length ? supabase.from('event_attendance').select('*').in('event_id', ids) : Promise.resolve({ data: [] }),
        ids.length ? supabase.from('session_attendance').select('*').in('session_id', ids) : Promise.resolve({ data: [] }),
        ids.length ? supabase.from('speech_scores').select('*').in('speech_id', ids) : Promise.resolve({ data: [] }),
      ]);
      const { data: trainees } = await supabase
        .from('profiles')
        .select('id,full_name,username,roll_number')
        .eq('role', 'trainee')
        .eq('is_deleted', false)
        .eq('enrollment_status', 'active')
        .eq('is_hidden', false)
        .order('full_name');
      return res.status(200).json({
        events: (events || []).map((e) => ({
          ...e,
          attendance: (attendance || []).filter((a) => a.event_id === e.id),
          event_attendance: (eventScores || []).filter((a) => a.event_id === e.id),
          session_attendance: (sessionScores || []).filter((a) => a.session_id === e.id),
          speech_scores: (speechScores || []).filter((a) => a.speech_id === e.id),
          rsvps: (rsvps || []).filter((rsvp) => rsvp.event_id === e.id && (trainees || []).some((trainee) => trainee.id === rsvp.trainee_id)).map((rsvp) => ({ ...rsvp, full_name: (trainees || []).find((trainee) => trainee.id === rsvp.trainee_id)?.full_name || 'Trainee', roll_number: (trainees || []).find((trainee) => trainee.id === rsvp.trainee_id)?.roll_number || null })),
        })),
        activeTraineeCount: (trainees || []).length,
        trainees: trainees || [],
      });
    }

    if (req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const body = req.body || {};

      if (req.query.action === 'pin') {
        const eventId = Number(body.eventId);
        if (!Number.isInteger(eventId)) return res.status(400).json({ error: 'Choose a valid announcement.' });
        const { data: item, error } = await supabase.from('events').update({ is_pinned: Boolean(body.isPinned) }).eq('id', eventId).eq('type', 'announcement').select('id,is_pinned').single();
        if (error) throw error;
        return res.status(200).json({ event: item });
      }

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

      if (req.query.action === 'speech-score') {
        const speechId = Number(body.speechId);
        const records = Array.isArray(body.records) ? body.records : [];
        const { data: speech } = await supabase.from('events').select('id,type').eq('id', speechId).maybeSingle();
        if (!speech || speech.type !== 'public_speaking_talk') return res.status(404).json({ error: 'Debate not found.' });
        for (const record of records) {
          const points = Number(record.points_awarded);
          if (!Number.isInteger(points) || points < 0 || points > 5) return res.status(400).json({ error: 'Debate scores must be whole points from 0 to 5.' });
          const traineeId = String(record.trainee_id || '');
          const { error } = await supabase.from('speech_scores').upsert({ speech_id: speechId, trainee_id: traineeId, points_awarded: points, notes: String(record.notes || '').trim().slice(0, 500) || null, marked_by: admin.id, updated_at: new Date().toISOString() }, { onConflict: 'speech_id,trainee_id' });
          if (error) throw error;
          await recomputeEventPoints(speechId, traineeId);
        }
        return res.status(200).json({ ok: true });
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
        const isSession = ['learning_session', 'workshop_other'].includes(event.type);
        if (!isSession && event.type !== 'professional_visit') {
          return res.status(400).json({ error: 'This item does not support attendance marking.' });
        }
        const table = isSession ? 'session_attendance' : 'event_attendance';
        const key = isSession ? 'session_id' : 'event_id';
        for (const record of records) {
          const traineeId = record.trainee_id;
          const attended = record.status === 'present';
          const updatedAt = new Date().toISOString();
          const { error: scoreError } = await supabase.from(table).upsert({
            [key]: eventId, trainee_id: traineeId, attended, points_awarded: attended ? 5 : 0,
            marked_by: admin.id, updated_at: updatedAt,
          }, { onConflict: `${key},trainee_id` });
          if (scoreError) throw scoreError;
          const { data: legacy } = await supabase.from('attendance').select('id').eq('event_id', eventId).eq('trainee_id', traineeId).maybeSingle();
          const legacyWrite = legacy
            ? await supabase.from('attendance').update({ status: attended ? 'present' : 'absent', marked_at: updatedAt }).eq('id', legacy.id)
            : await supabase.from('attendance').insert({ event_id: eventId, trainee_id: traineeId, status: attended ? 'present' : 'absent', marked_at: updatedAt });
          if (legacyWrite.error) throw legacyWrite.error;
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
        const { data: recipient } = await supabase.from('profiles').select('id').eq('id', recipientIds[0]).eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active').eq('is_hidden', false).maybeSingle();
        if (!recipient) return res.status(400).json({ error: 'The selected trainee is unavailable.' });
      }
      if (!title) return res.status(400).json({ error: 'Please give the event a title.' });
      if (!startsAt) return res.status(400).json({ error: 'Please choose the date and time.' });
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
        .eq('enrollment_status', 'active')
        .eq('is_hidden', false);
      const targetIds = recipientIds.length ? recipientIds : (activeRecipients || []).map((trainee) => trainee.id);
      const { data: event, error } = await supabase
        .from('events')
        .insert({ type, title, starts_at: startsAt, announcement_date: announcementDate, announcement_time: announcementTime, message, duration: type === 'public_speaking_talk' ? String(body.duration || '3–5 minutes').trim() || '3–5 minutes' : '3–5 minutes', meeting_link: type === 'public_speaking_talk' ? String(body.meetingLink || '').trim() || null : null, speaker_name: ['learning_session', 'workshop_other'].includes(type) ? String(body.speakerName || '').trim() || null : null, image_url: imageUrl || null, location: String(body.location || '').trim() || null, recipient_ids: targetIds, is_pinned: type === 'announcement' && Boolean(body.isPinned), send_email_on_publish: Boolean(body.sendEmailOnPublish), email_sent_at: null, ...await approvalFields(admin.id) })
        .select()
        .single();
      if (error) throw error;
      const approvalRequired = event.approval_status === 'pending_approval';
      if (!approvalRequired && event.send_email_on_publish) await sendPublishedContentEmails('event', event);

      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'event_created',
        detail: `Created ${type === 'public_speaking_talk' ? 'Debate' : type.replace(/_/g, ' ')} "${title}" on ${formatPkt(startsAt)}`,
      });
      return res.status(201).json({ event, approvalRequired });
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
      const recipientIds = Array.isArray(body.recipientIds) ? [...new Set(body.recipientIds.filter((recipientId) => typeof recipientId === 'string' && recipientId))] : existing.recipient_ids || [];
      if (recipientIds.length > 1) return res.status(400).json({ error: 'Choose All Trainees or one individual trainee.' });
      if (recipientIds.length) {
        const { data: recipient } = await supabase.from('profiles').select('id').eq('id', recipientIds[0]).eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active').eq('is_hidden', false).maybeSingle();
        if (!recipient) return res.status(400).json({ error: 'The selected trainee is unavailable.' });
      }
      const { data: activeRecipients } = await supabase.from('profiles').select('id').eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active')
        .eq('is_hidden', false);
      const targetIds = recipientIds.length ? recipientIds : (activeRecipients || []).map((recipient) => recipient.id);
      const { error } = await supabase.from('events').update({
        title, message, starts_at: startsAt, type,
        speaker_name: ['learning_session', 'workshop_other'].includes(type) ? String(body.speakerName ?? existing.speaker_name ?? '').trim() || null : null,
        announcement_date: announcementDate,
        announcement_time: announcementTime,
        location: type === 'public_speaking_talk' ? null : String(body.location ?? existing.location ?? '').trim() || null,
        meeting_link: type === 'public_speaking_talk' ? String(body.meetingLink ?? existing.meeting_link ?? '').trim() || null : existing.meeting_link || null,
        duration: type === 'public_speaking_talk' ? String(body.duration ?? existing.duration ?? '3–5 minutes').trim() || '3–5 minutes' : existing.duration || '3–5 minutes',
        image_url: String(body.imageUrl ?? existing.image_url ?? '').trim() || null,
        is_pinned: type === 'announcement' ? body.isPinned === undefined ? Boolean(existing.is_pinned) : Boolean(body.isPinned) : false,
        recipient_ids: targetIds,
        send_email_on_publish: body.sendEmailOnPublish === undefined ? Boolean(existing.send_email_on_publish) : Boolean(body.sendEmailOnPublish),
        email_sent_at: existing.email_sent_at || null,
        ...await approvalFields(admin.id, { forceApproval: true }),
        updated_at: new Date().toISOString(),
      }).eq('id', id);
      if (error) throw error;
      return res.status(200).json({ ok: true, message: 'Submitted for Admin Officer approval (0/2 approved).' });
    }

    if (req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const id = Number(req.body?.id || req.query.id);
      const { data: existing } = await supabase.from('events').select('*').eq('id', id).maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Event not found.' });
      await supabase.from('attendance').delete().eq('event_id', id);
      await supabase.from('points_ledger').delete().in('source_type', ['attendance', 'event', 'session', 'speaking_topic']).eq('event_id', id);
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
