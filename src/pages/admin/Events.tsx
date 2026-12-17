import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, Clock3, Mail, MapPin, Mic2, Pin, Plus, Trash2, Users, Video, XCircle } from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  eventTypeEmoji,
  eventTypeLabel,
  formatEventDate,
  formatEventTime,
  pktDateTimeInput,
  pktInputToIso,
  getGoogleMapsUrl,
} from '../../lib/format';
import type { AttendanceRow, EventItem, EventType } from '../../lib/types';
import { uploadEventImage } from '../../lib/upload';
import { FormattedText } from '../../components/FormattedText';
import { cropImageSquare } from '../../lib/image';
import { SpeakingScoreModal } from './SpeakingScoreModal';
import { useToast } from '../../contexts/ToastContext';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Skeleton,
  inputClass,
} from '../../components/ui';

function toTwelveHourTime(value: string) {
  const [hourText, minute] = value.split(':');
  const hour = Number(hourText);
  if (!Number.isFinite(hour) || !minute) return '09:00 AM';
  return `${hour % 12 || 12}:${minute} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function toTwentyFourHourTime(value: string) {
  const match = /^(1[0-2]|[1-9]):([0-5]\d)\s*(AM|PM)$/i.exec(value.trim());
  if (!match) return null;
  let hour = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') hour += 12;
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
}

interface TraineeOption {
  id: string;
  full_name: string;
  username: string;
  roll_number?: string | null;
}

type EventPageType = 'event' | 'session' | 'speech' | 'announcement';
const PAGE_CONFIG: Record<EventPageType, { type: EventType; title: string; newLabel: string; titleLabel: string }> = {
  event: { type: 'professional_visit', title: 'Events', newLabel: 'New Event', titleLabel: 'Event Title' },
  session: { type: 'learning_session', title: 'Learning Sessions', newLabel: 'New Session', titleLabel: 'Session Title' },
  speech: { type: 'public_speaking_talk', title: 'Debate', newLabel: 'New Debate', titleLabel: 'Debate' },
  announcement: { type: 'announcement', title: 'Announcements', newLabel: 'New Announcement', titleLabel: 'Announcement Title' },
};
const PAGE_TYPES: Record<EventPageType, EventType[]> = {
  event: ['professional_visit'],
  session: ['learning_session', 'workshop_other'],
  speech: ['public_speaking_talk'],
  announcement: ['announcement'],
};

function AttendanceModal({
  event,
  trainees,
  onClose,
  onSaved,
}: {
  event: EventItem | null;
  trainees: TraineeOption[];
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [marks, setMarks] = useState<Record<string, 'present' | 'absent'>>({});
  const [busy, setBusy] = useState(false);
  const [traineeSearch, setTraineeSearch] = useState('');

  useEffect(() => {
    if (!event) return;
    const next: Record<string, 'present' | 'absent'> = {};
    trainees.forEach((t) => {
      const existing = (event.attendance || []).find((a) => a.trainee_id === t.id);
      next[t.id] = existing?.status === 'present' ? 'present' : 'absent';
    });
    setMarks(next);
  }, [event, trainees]);

  if (!event) return null;

  const save = async () => {
    setBusy(true);
    try {
      const records: AttendanceRow[] = trainees.map((t) => ({
        event_id: event.id,
        trainee_id: t.id,
        status: marks[t.id] || 'absent',
      }));
      await apiSend('/api/events?action=attendance', 'POST', { eventId: event.id, records });
      toast.push('Attendance saved and points updated.', 'success');
      await onSaved();
      onClose();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not save attendance.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Mark Attendance (5 pts) — ${event.title}`}
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            variant="secondary"
            onClick={() => {
              const next: Record<string, 'present' | 'absent'> = {};
              trainees.forEach((t) => {
                const going = (event.rsvps || []).some((rsvp) => rsvp.trainee_id === t.id && rsvp.status === 'going');
                next[t.id] = event.type === 'professional_visit' && !going ? 'absent' : 'present';
              });
              setMarks(next);
            }}
          >
            {event.type === 'professional_visit' ? 'Mark All "Going" as Attended' : 'Mark All Attended (5 pts)'}
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} loading={busy}>
              Save attendance
            </Button>
          </div>
        </div>
      }
    >
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        {event.type === 'professional_visit' ? 'Going is only an RSVP; mark attendance separately to award 5 points.' : 'Attended awards 5 points; Absent awards 0 points.'}
      </p>
      <input autoFocus className={`${inputClass} mb-3 min-h-12 text-base`} placeholder="Search trainee" value={traineeSearch} onChange={(e) => setTraineeSearch(e.target.value)} />
      <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
        {trainees.filter((t) => t.full_name.toLowerCase().includes(traineeSearch.toLowerCase())).map((trainee) => (
          <li
            key={trainee.id}
            className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
          >
            <span className="min-w-0 flex-1 text-sm font-semibold">{trainee.full_name}{event.type === 'professional_visit' ? <span className="ml-2 text-xs font-normal text-slate-500">RSVP: {(event.rsvps || []).find((rsvp) => rsvp.trainee_id === trainee.id)?.status === 'going' ? 'Going' : (event.rsvps || []).find((rsvp) => rsvp.trainee_id === trainee.id)?.status === 'not_going' ? 'Not Going' : 'No Response'}</span> : null}</span>
            <div className="flex gap-1.5">
              {(['present', 'absent'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setMarks((prev) => ({ ...prev, [trainee.id]: status }))}
                  className={`rounded-xl px-3 py-2 text-xs font-bold capitalize transition ${
                    marks[trainee.id] === status
                      ? status === 'present'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {status === 'present' ? 'Attended (5 pts)' : 'Absent (0 pts)'}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

export default function Events({ pageType = 'event' }: { pageType?: EventPageType }) {
  const toast = useToast();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [trainees, setTrainees] = useState<TraineeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTraineeCount, setActiveTraineeCount] = useState(0);
  const [openResponsesId, setOpenResponsesId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [listFilter, setListFilter] = useState<'all' | 'returned'>('all');
  const [attendanceEvent, setAttendanceEvent] = useState<EventItem | null>(null);
  const [scoreEvent, setScoreEvent] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState<EventItem | null>(null);
  const [busy, setBusy] = useState(false);

  const { type, title: pageTitle, newLabel, titleLabel } = PAGE_CONFIG[pageType];
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  const [speakingTime, setSpeakingTime] = useState('09:00 AM');
  const [announcementDate, setAnnouncementDate] = useState('');
  const [announcementTime, setAnnouncementTime] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [message, setMessage] = useState('');
  const [sessionBy, setSessionBy] = useState('');
  const [location, setLocation] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [duration, setDuration] = useState('3–5 minutes');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [assignTo, setAssignTo] = useState<'all' | 'individual'>('all');
  const [selectedRecipientId, setSelectedRecipientId] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => () => {
    if (imagePreviewUrl.startsWith('blob:')) URL.revokeObjectURL(imagePreviewUrl);
  }, [imagePreviewUrl]);

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ events: EventItem[]; trainees: TraineeOption[]; activeTraineeCount: number }>('/api/events');
      setEvents(data.events);
      setTrainees(data.trainees);
      setActiveTraineeCount(data.activeTraineeCount);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : pageType === 'speech' ? 'Could not load debates.' : 'Could not load events.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
    if (pageType !== 'event') return;
    const refresh = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(refresh);
  }, [load, pageType]);

  const sendEventEmail = async (event: EventItem) => {
    setBusy(true);
    try {
      await apiSend('/api/approvals', 'POST', { action: 'send-email', contentType: 'event', id: event.id });
      toast.push(pageType === 'speech' ? 'Debate email sent to active trainees.' : 'Email notification sent to active trainees.', 'success');
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : pageType === 'speech' ? 'Could not send Debate email.' : 'Could not send event email.', 'error');
    } finally { setBusy(false); }
  };

  const create = async (sendEmailOnPublish = false) => {
    const next: Record<string, string> = {};
    if (!title.trim()) next.title = 'Please enter a title.';
    if (pageType !== 'announcement' && !when) next.when = 'Please choose the date and time.';
    if (pageType === 'speech' && !toTwentyFourHourTime(speakingTime)) next.speakingTime = 'Enter a time such as 2:30 PM.';
    if (!message.trim()) next.message = 'Please enter a description.';
    if (type === 'professional_visit' && !editingEvent && !imageUrl && !pendingImage) next.image = 'Please select an event picture.';
    if (assignTo === 'individual' && !selectedRecipientId) next.recipients = 'Choose a trainee to receive this post.';
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setBusy(true);
    try {
      let submitImageUrl = imageUrl;
      if (pendingImage) {
        const uploadedImage = await uploadEventImage(pendingImage, () => {});
        submitImageUrl = uploadedImage.publicUrl;
      }
      const payload = {
        id: editingEvent?.id,
        type,
        title,
        startsAt: when ? pktInputToIso(pageType === 'speech' ? `${when.split('T')[0]}T${toTwentyFourHourTime(speakingTime) || '09:00'}` : when) : editingEvent?.starts_at || new Date().toISOString(),
        announcementDate: pageType === 'announcement' ? announcementDate : null,
        announcementTime: pageType === 'announcement' ? announcementTime : null,
        isPinned: pageType === 'announcement' ? isPinned : false,
        message,
        duration: pageType === 'speech' ? duration.trim() || '3–5 minutes' : undefined,
        meetingLink: pageType === 'speech' ? meetingLink.trim() : null,
        speakerName: pageType === 'session' ? sessionBy.trim() : null,
        imageUrl: submitImageUrl,
        location: pageType === 'speech' ? null : location,
        recipientIds: assignTo === 'individual' ? [selectedRecipientId] : [],
        sendEmailOnPublish: editingEvent ? Boolean(editingEvent.send_email_on_publish) : sendEmailOnPublish,
      };
      const result = await apiSend<{ approvalRequired?: boolean }>('/api/events', editingEvent ? 'PUT' : 'POST', payload);
      toast.push(editingEvent ? 'Submitted for Admin Officer approval (0/2 approved).' : result.approvalRequired ? sendEmailOnPublish ? 'Created with email enabled — submitted for Admin Officer approval.' : 'Created without email — submitted for Admin Officer approval.' : sendEmailOnPublish ? 'Created and published; email sent to active trainees.' : 'Created and published immediately without email.', 'success');
      setCreateOpen(false);
      setEditingEvent(null);
      setTitle('');
      setWhen('');
      setSpeakingTime('09:00 AM');
      setAnnouncementDate('');
      setAnnouncementTime('');
      setMessage('');
      setSessionBy('');
      setLocation('');
      setMeetingLink('');
      setDuration('3–5 minutes');
      setImageUrl('');
      setImagePreviewUrl('');
      setPendingImage(null);
      setAssignTo('all');
      setSelectedRecipientId('');
      setErrors({});
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : pageType === 'speech' ? 'Could not create the debate.' : 'Could not create the event.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (event: EventItem) => {
    setEditingEvent(event);
    setTitle(event.title);
    setWhen(event.type === 'announcement' ? '' : pktDateTimeInput(event.starts_at));
    if (event.type === 'public_speaking_talk') setSpeakingTime(toTwelveHourTime(pktDateTimeInput(event.starts_at).split('T')[1] || '09:00'));
    setAnnouncementDate(event.announcement_date || '');
    setAnnouncementTime(event.announcement_time?.slice(0, 5) || '');
    setIsPinned(Boolean(event.is_pinned));
    setMessage(event.message || '');
    setSessionBy(event.speaker_name || '');
    setLocation(event.location || event.venue || '');
    setMeetingLink(event.meeting_link || '');
    setDuration(event.duration || '3–5 minutes');
    setImageUrl(event.image_url || '');
    setImagePreviewUrl(event.image_url || '');
    setPendingImage(null);
    const recipientId = event.recipient_ids?.length === 1 ? event.recipient_ids[0] : '';
    setAssignTo(recipientId ? 'individual' : 'all');
    setSelectedRecipientId(recipientId);
    setErrors({});
    setCreateOpen(true);
  };

  const togglePin = async (event: EventItem) => {
    const nextPinned = !event.is_pinned;
    setEvents((current) => current.map((item) => item.id === event.id ? { ...item, is_pinned: nextPinned } : item));
    try {
      await apiSend('/api/events?action=pin', 'POST', { eventId: event.id, isPinned: nextPinned });
      toast.push(nextPinned ? 'Announcement pinned to the top.' : 'Announcement unpinned.', 'success');
      await load();
    } catch (error) {
      setEvents((current) => current.map((item) => item.id === event.id ? { ...item, is_pinned: !nextPinned } : item));
      toast.push(error instanceof Error ? error.message : 'Could not update pin.', 'error');
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiSend('/api/events', 'DELETE', { id: deleting.id });
      toast.push(deleting.type === 'public_speaking_talk' ? 'Debate deleted.' : 'Event deleted.', 'success');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not delete.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const pageEvents = events.filter((event) => PAGE_TYPES[pageType].includes(event.type) && (listFilter === 'all' || event.approval_status === 'rejected')).sort((a, b) => pageType === 'announcement' ? Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime() : 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={pageTitle}
        action={
          <Button icon={<Plus className="h-5 w-5" />} onClick={() => { setEditingEvent(null); setAnnouncementDate(''); setAnnouncementTime(''); setIsPinned(false); setImageUrl(''); setImagePreviewUrl(''); setPendingImage(null); setCreateOpen(true); }}>
            {newLabel}
          </Button>
        }
      />
      <div className="flex gap-2" role="group" aria-label="Filter posts">
        <Button size="sm" variant={listFilter === 'all' ? 'primary' : 'secondary'} onClick={() => setListFilter('all')}>All Posts</Button>
        <Button size="sm" variant={listFilter === 'returned' ? 'primary' : 'secondary'} onClick={() => setListFilter('returned')}>Returned / Rejected</Button>
      </div>

      {loading ? (
        <Skeleton className="h-64" />
      ) : pageEvents.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="h-7 w-7" />}
            title={`No ${pageTitle.toLowerCase()} yet`}
            description={`Create a new ${pageTitle.toLowerCase()} post.`}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {pageEvents.map((event) => {
            const present = (event.attendance || []).filter((a) => a.status === 'present').length;
            const venueOrLink = event.meeting_link || event.location || event.venue || '';
            const dateLabel = event.type === 'announcement' ? event.announcement_date ? formatEventDate(`${event.announcement_date}T00:00:00+05:00`) : '' : formatEventDate(event.starts_at);
            const timeLabel = event.type === 'announcement' ? event.announcement_time ? formatEventTime(`2000-01-01T${event.announcement_time.slice(0, 5)}:00+05:00`) : '' : formatEventTime(event.starts_at);
            const individualRecipient = event.recipient_ids?.length === 1 ? trainees.find((trainee) => trainee.id === event.recipient_ids?.[0]) : null;
            const venueIsUrl = /^https?:\/\//i.test(venueOrLink);
            return (
              <Card key={event.id} className="border border-gray-200/80 p-4 dark:border-slate-700">
                {event.image_url ? <img src={event.image_url} alt={event.title} className="mb-4 aspect-square w-full max-w-sm rounded-xl bg-gray-100 object-cover" /> : null}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    {individualRecipient ? <span className="mb-2 inline-flex rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700">{individualRecipient.full_name}</span> : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <span aria-hidden="true">{eventTypeEmoji(event.type)}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {eventTypeLabel(event.type)}
                      </span>
                    </div>
                    <h2 className="mt-1 break-words text-lg font-bold leading-snug text-gray-900 dark:text-slate-50 sm:text-xl">{event.title}</h2>
                    {event.speaker_name ? <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Session taken by: <span className="font-semibold">{event.speaker_name}</span></p> : null}
                    {event.approval_status ? <span className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${event.approval_status === 'rejected' ? 'bg-rose-100 text-rose-700' : event.approval_status === 'approved' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{event.approval_status === 'pending_approval' ? 'Pending approval · 0/2' : event.approval_status === 'rejected' ? 'Rejected' : 'Approved'}</span> : null}
                    {event.rejection_reason ? <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><strong>Rejected By:</strong> {event.rejected_by_name || 'Admin Officer'}<br/><strong>Reason:</strong> {event.rejection_reason}</p> : null}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {dateLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><CalendarDays className="h-3.5 w-3.5" />{dateLabel}</span> : null}
                      {timeLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><Clock3 className="h-3.5 w-3.5" />{timeLabel}</span> : null}
                      {venueOrLink && event.type === 'professional_visit' ? <a href={getGoogleMapsUrl(venueOrLink)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#146C38] px-4 py-2.5 text-sm font-medium text-white transition active:scale-[0.99] sm:w-auto"><MapPin className="h-4 w-4" />Click to open Maps</a> : null}
                      {venueOrLink && event.type !== 'professional_visit' && venueIsUrl ? <a href={event.meeting_link || venueOrLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#146C38] px-4 py-2.5 text-sm font-medium text-white transition active:scale-[0.99] sm:w-auto"><Video className="h-4 w-4" />Join Meeting</a> : null}
                      {venueOrLink && event.type !== 'professional_visit' && !venueIsUrl ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#146C38] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs"><Video className="h-3.5 w-3.5" />{venueOrLink}</span> : null}
                    </div>
                    {event.message ? (
                      <div className="mt-3 mb-3 rounded-xl border border-[#146C38]/35 bg-[#F2F9F4] p-3.5 sm:p-4 text-sm text-gray-800 leading-relaxed whitespace-pre-line break-words dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-slate-200">
                        <FormattedText>{event.message}</FormattedText>
                      </div>
                    ) : null}
                    {event.type !== 'announcement' ? <>
                      {event.type === 'public_speaking_talk'
                        ? <p className="mt-2 text-xs font-semibold text-teal-700 dark:text-teal-300">{(event.speech_scores || []).length} trainees scored · {(event.speech_scores || []).reduce((sum, score) => sum + score.points_awarded, 0)} points total</p>
                        : <p className="mt-2 text-xs font-semibold text-teal-700 dark:text-teal-300">{present} attended · {(event.attendance || []).length} marked</p>}
                      {pageType === 'event' ? (() => {
                        const activeIds = new Set(trainees.map((trainee) => trainee.id));
                        const validRsvps = (event.rsvps || []).filter((rsvp) => activeIds.has(rsvp.trainee_id));
                        const going = validRsvps.filter((rsvp) => rsvp.status === 'going').length;
                        const notGoing = validRsvps.filter((rsvp) => rsvp.status === 'not_going').length;
                        const unanswered = Math.max(0, activeTraineeCount - going - notGoing);
                        return <div className="mt-2">
                          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Going: {going} <span className="px-1 text-slate-300">·</span> Not Going: {notGoing} <span className="px-1 text-slate-300">·</span> No Response: {unanswered}</p>
                          <button type="button" onClick={() => setOpenResponsesId(openResponsesId === event.id ? null : event.id)} aria-expanded={openResponsesId === event.id} className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200">{openResponsesId === event.id ? 'Hide Responses' : 'View Responses'}</button>
                          {openResponsesId === event.id ? <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-700">{trainees.map((trainee) => {
                            const response = validRsvps.find((rsvp) => rsvp.trainee_id === trainee.id);
                            return <li key={trainee.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-medium text-slate-800 dark:text-slate-100">{trainee.full_name} <span className="text-slate-500">· {trainee.roll_number || trainee.username}</span></span><span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${response?.status === 'going' ? 'bg-emerald-100 text-emerald-800' : response?.status === 'not_going' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'}`}>{response?.status === 'going' ? <><Check className="h-3 w-3" />Going</> : response?.status === 'not_going' ? <><XCircle className="h-3 w-3" />Not Going</> : 'Pending'}</span></li>;
                          })}</ul> : null}
                        </div>;
                      })() : null}
                    </> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {event.approval_status === 'approved' && !event.email_sent_at ? <Button size="sm" variant="secondary" icon={<Mail className="h-4 w-4" />} disabled={busy} onClick={() => void sendEventEmail(event)}>Send Email</Button> : null}
                    {pageType === 'announcement' ? <Button size="sm" variant="secondary" icon={<Pin className="h-4 w-4" />} onClick={() => void togglePin(event)}>{event.is_pinned ? 'Unpin' : 'Pin'}</Button> : null}
                    <Button size="sm" variant="secondary" onClick={() => openEdit(event)}>Edit &amp; Resubmit</Button>
                    {['event', 'session'].includes(pageType) && event.type !== 'announcement' ? (
                      <Button size="sm" variant="secondary" icon={<Users className="h-4 w-4" />} onClick={() => setAttendanceEvent(event)}>
                        Mark Attendance (5 pts)
                      </Button>
                    ) : null}
                    {pageType === 'speech' && event.type === 'public_speaking_talk' ? (
                      <Button size="sm" variant="secondary" icon={<Mic2 className="h-4 w-4" />} onClick={() => setScoreEvent(event)}>Score Trainees (0–5 pts)</Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 className="h-4 w-4" />}
                      onClick={() => setDeleting(event)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => { setCreateOpen(false); setEditingEvent(null); }}
        title={editingEvent ? 'Edit & Resubmit' : newLabel}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => { setCreateOpen(false); setEditingEvent(null); }} disabled={busy}>Cancel</Button>
            {editingEvent ? <Button onClick={() => void create()} loading={busy} disabled={uploadingImage}>Save &amp; Resubmit</Button> : <>
              <button type="button" onClick={() => void create(false)} disabled={busy || uploadingImage} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#146C38] bg-white px-5 py-3 text-sm font-bold text-[#146C38] hover:bg-[#F2F9F4] disabled:opacity-50">Create</button>
              <button type="button" onClick={() => void create(true)} disabled={busy || uploadingImage} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#146C38] px-5 py-3 text-sm font-bold text-white hover:bg-[#0f542b] disabled:opacity-50"><Mail className="h-4 w-4"/>Create &amp; Email</button>
            </>}
          </div>
        }
      >
        <div className="space-y-4">
          <Field label={titleLabel} required error={errors.title}>
            <input
              className={inputClass}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={pageType === 'speech' ? 'Enter the debate prompt' : 'e.g. How to present your work'}
            />
          </Field>
          {pageType === 'speech' ? <Field label="Debate Duration" required><input className={inputClass} value={duration} onChange={(event) => setDuration(event.target.value)} placeholder="3–5 minutes" /></Field> : null}
          {pageType === 'session' ? <Field label="Session taken by (optional)"><input className={inputClass} value={sessionBy} onChange={(event) => setSessionBy(event.target.value)} placeholder="Enter the name of the session leader" /></Field> : null}
          {pageType === 'announcement' ? <>
            <Field label="Date (Optional)">
              <input type="date" className={inputClass} value={announcementDate} onChange={(event) => setAnnouncementDate(event.target.value)} />
            </Field>
            <Field label="Time (Optional)">
              <input type="time" className={inputClass} value={announcementTime} onChange={(event) => setAnnouncementTime(event.target.value)} />
            </Field>
            <label className="flex min-h-[44px] items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-[#146C38]"><input type="checkbox" checked={isPinned} onChange={(event) => setIsPinned(event.target.checked)} className="h-4 w-4 accent-[#146C38]" />Pin announcement to top</label>
          </> : <>
            <Field label="Date" required error={errors.when}>
              <input type="date" className={inputClass} value={when.split('T')[0] || ''} onChange={(event) => setWhen(`${event.target.value}T${when.split('T')[1] || '09:00'}`)} />
            </Field>
            <Field label={pageType === 'speech' ? 'Time (AM/PM)' : 'Time'} required error={errors.speakingTime}>
              {pageType === 'speech'
                ? <input type="text" className={inputClass} value={speakingTime} onChange={(event) => setSpeakingTime(event.target.value)} placeholder="e.g. 2:30 PM" />
                : <input type="time" className={inputClass} value={when.split('T')[1] || ''} onChange={(event) => setWhen(`${when.split('T')[0] || ''}T${event.target.value}`)} />}
            </Field>
          </>}
          {pageType === 'speech' ? <Field label="Meeting Link">
            <div className="relative"><Video className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-10`} value={meetingLink} onChange={(event) => setMeetingLink(event.target.value)} placeholder="Paste meeting link" /></div>
          </Field> : pageType === 'event' ? <Field label="Location / Google Maps Link">
            <div className="relative"><MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-10`} value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Paste a Google Maps URL or enter a venue/address" /></div>
          </Field> : pageType === 'session' ? <Field label="Meeting Link">
            <div className="relative"><Video className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-10`} value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Paste meeting link" /></div>
          </Field> : null}
          <Field label={pageType === 'announcement' ? 'Message / Description' : pageType === 'speech' ? 'Debate Details' : 'Description'} required error={errors.message}>
            <textarea
              className={`${inputClass} min-h-24`}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={pageType === 'announcement' ? 'Write your announcement' : pageType === 'speech' ? 'Add debate details for trainees' : 'Add details for trainees'}
            />
          </Field>
          <Field label={pageType === 'event' ? 'Event Picture (Square Crop)' : 'Optional Attachment / Image'} required={false} error={errors.image}>
            <input id="event-image-picker" type="file" accept="image/*" className={inputClass} aria-label={pageType === 'event' ? 'Choose event picture' : 'Choose optional image'} disabled={uploadingImage} onChange={async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = '';
              if (!file) return;
              if (!file.type.startsWith('image/')) { setErrors((prev) => ({ ...prev, image: 'Choose a valid image.' })); return; }
              setUploadingImage(true);
              try {
                if (pageType === 'event') {
                  const croppedFile = await cropImageSquare(file);
                  setPendingImage(croppedFile);
                  setImageUrl('');
                  setImagePreviewUrl(URL.createObjectURL(croppedFile));
                } else {
                  const uploaded = await uploadEventImage(file, () => {});
                  setPendingImage(null);
                  setImageUrl(uploaded.publicUrl);
                  setImagePreviewUrl(uploaded.viewUrl);
                }
                setErrors((prev) => ({ ...prev, image: '' }));
              } catch (err) {
                setErrors((prev) => ({ ...prev, image: err instanceof Error ? err.message : 'Image processing failed.' }));
              } finally { setUploadingImage(false); }
            }} />
            {pageType === 'event' ? <p className="mt-1 text-xs text-slate-500">Image is center-cropped to a square and previewed here. It uploads when you submit the event.</p> : null}
            {imagePreviewUrl ? <div className="mt-3 flex flex-wrap items-end gap-3"><img src={imagePreviewUrl} alt="Square event image preview" className={pageType === 'event' ? 'aspect-square w-44 rounded-xl border border-gray-200 bg-gray-50 object-cover shadow-sm sm:w-52 dark:border-slate-700' : 'mt-2 max-h-40 rounded-xl object-cover'} />{pageType === 'event' ? <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="secondary" onClick={() => document.getElementById('event-image-picker')?.click()}>Replace Image</Button><Button type="button" size="sm" variant="secondary" onClick={() => { setImageUrl(''); setImagePreviewUrl(''); setPendingImage(null); }}>Remove Image</Button></div> : null}</div> : null}
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">Send to <span className="text-rose-500">*</span></p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={() => setAssignTo('all')} className={`rounded-xl border p-3 text-left text-sm font-semibold ${assignTo === 'all' ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
                Send to All<span className="mt-0.5 block text-xs font-normal text-slate-500">{trainees.length} current trainee(s)</span>
              </button>
              <button type="button" onClick={() => setAssignTo('individual')} className={`rounded-xl border p-3 text-left text-sm font-semibold ${assignTo === 'individual' ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
                Send to Individual<span className="mt-0.5 block text-xs font-normal text-slate-500">Choose a specific trainee</span>
              </button>
            </div>
            {assignTo === 'individual' ? <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-800">
              {trainees.map((trainee) => <label key={trainee.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-teal-600" checked={selectedRecipientId === trainee.id} onChange={() => setSelectedRecipientId(selectedRecipientId === trainee.id ? '' : trainee.id)} />{trainee.full_name}
              </label>)}
            </div> : null}
            {errors.recipients ? <p className="mt-1.5 text-sm font-medium text-rose-600">{errors.recipients}</p> : null}
          </div>
        </div>
      </Modal>

      <AttendanceModal
        event={attendanceEvent}
        trainees={trainees}
        onClose={() => setAttendanceEvent(null)}
        onSaved={load}
      />

      <SpeakingScoreModal event={scoreEvent} trainees={trainees} onClose={() => setScoreEvent(null)} onSaved={load} />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={deleting?.type === 'public_speaking_talk' ? 'Delete this debate?' : 'Delete this event?'}
        message={deleting?.type === 'public_speaking_talk' ? 'The debate and its scores will be removed.' : 'Attendance and the points earned from this event will be removed.'}
        confirmLabel={deleting?.type === 'public_speaking_talk' ? 'Delete debate' : 'Delete event'}
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

export { pktDateTimeInput };
