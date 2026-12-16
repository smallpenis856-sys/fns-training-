import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Clock3, MapPin, Plus, Trash2, Users, Video } from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  eventTypeEmoji,
  eventTypeLabel,
  formatEventDate,
  formatEventTime,
  pktDateTimeInput,
  pktInputToIso,
} from '../../lib/format';
import type { AttendanceRow, EventItem, EventType } from '../../lib/types';
import { uploadEventImage } from '../../lib/upload';
import { cropImageSquare } from '../../lib/image';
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

interface TraineeOption {
  id: string;
  full_name: string;
  username: string;
}

type EventPageType = 'event' | 'session' | 'speech' | 'announcement';
const PAGE_CONFIG: Record<EventPageType, { type: EventType; title: string; newLabel: string; titleLabel: string }> = {
  event: { type: 'professional_visit', title: 'Events', newLabel: 'New Event', titleLabel: 'Event Title' },
  session: { type: 'learning_session', title: 'Learning Sessions', newLabel: 'New Session', titleLabel: 'Session Title' },
  speech: { type: 'public_speaking_talk', title: 'Speeches / Public Speaking', newLabel: 'New Speech / Talk', titleLabel: 'Speech Title' },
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
      title={`${['professional_visit', 'in_person_workshop'].includes(event.type) ? 'Gate-check attendance' : 'Attendance'} — ${event.title}`}
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            variant="secondary"
            onClick={() => {
              const next: Record<string, 'present' | 'absent'> = {};
              trainees.forEach((t) => {
                next[t.id] = 'present';
              });
              setMarks(next);
            }}
          >
            Mark all present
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
        {['professional_visit', 'in_person_workshop'].includes(event.type) ? 'Gate-check: search a trainee and tap Present or Absent.' : 'Present gives the trainee +1 point.'}
      </p>
      <input autoFocus className={`${inputClass} mb-3 min-h-12 text-base`} placeholder="Search trainee" value={traineeSearch} onChange={(e) => setTraineeSearch(e.target.value)} />
      <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
        {trainees.filter((t) => t.full_name.toLowerCase().includes(traineeSearch.toLowerCase())).map((trainee) => (
          <li
            key={trainee.id}
            className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
          >
            <span className="min-w-0 flex-1 text-sm font-semibold">{trainee.full_name}</span>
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
                  {status}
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
  const [createOpen, setCreateOpen] = useState(false);
  const [attendanceEvent, setAttendanceEvent] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState<EventItem | null>(null);
  const [busy, setBusy] = useState(false);

  const { type, title: pageTitle, newLabel, titleLabel } = PAGE_CONFIG[pageType];
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  const [announcementDate, setAnnouncementDate] = useState('');
  const [announcementTime, setAnnouncementTime] = useState('');
  const [message, setMessage] = useState('');
  const [location, setLocation] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [assignTo, setAssignTo] = useState<'all' | 'individual'>('all');
  const [selectedRecipientId, setSelectedRecipientId] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ events: EventItem[]; trainees: TraineeOption[] }>('/api/events');
      setEvents(data.events);
      setTrainees(data.trainees);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not load events.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    const next: Record<string, string> = {};
    if (!title.trim()) next.title = 'Please enter a title.';
    if (pageType !== 'announcement' && !when) next.when = 'Please choose the date and time.';
    if (!message.trim()) next.message = 'Please enter a description.';
    if (type === 'professional_visit' && !imageUrl && !pendingImage) next.image = 'Please select an event picture.';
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
      await apiSend('/api/events', 'POST', {
        type,
        title,
        startsAt: when ? pktInputToIso(when) : new Date().toISOString(),
        announcementDate: pageType === 'announcement' ? announcementDate : null,
        announcementTime: pageType === 'announcement' ? announcementTime : null,
        message,
        imageUrl: submitImageUrl,
        location,
        recipientIds: assignTo === 'individual' ? [selectedRecipientId] : [],
      });
      toast.push('Post created and recipients emailed.', 'success');
      setCreateOpen(false);
      setTitle('');
      setWhen('');
      setAnnouncementDate('');
      setAnnouncementTime('');
      setMessage('');
      setLocation('');
      setImageUrl('');
      setImagePreviewUrl('');
      setAssignTo('all');
      setSelectedRecipientId('');
      setErrors({});
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not create the event.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiSend('/api/events', 'DELETE', { id: deleting.id });
      toast.push('Event deleted.', 'success');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not delete.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const pageEvents = events.filter((event) => PAGE_TYPES[pageType].includes(event.type));

  return (
    <div className="space-y-5">
      <PageHeader
        title={pageTitle}
        action={
          <Button icon={<Plus className="h-5 w-5" />} onClick={() => setCreateOpen(true)}>
            {newLabel}
          </Button>
        }
      />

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
              <Card key={event.id} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    {individualRecipient ? <span className="mb-2 inline-flex rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700">{individualRecipient.full_name}</span> : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <span aria-hidden="true">{eventTypeEmoji(event.type)}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {eventTypeLabel(event.type)}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                      {event.title}
                    </h2>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {dateLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><CalendarDays className="h-3.5 w-3.5" />{dateLabel}</span> : null}
                      {timeLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><Clock3 className="h-3.5 w-3.5" />{timeLabel}</span> : null}
                      {venueOrLink ? venueIsUrl
                        ? <a href={venueOrLink} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full break-all items-center gap-1.5 rounded-full bg-[#146C38] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#11592E]"><Video className="h-3.5 w-3.5" />{venueOrLink}</a>
                        : <span className="inline-flex items-center gap-1.5 rounded-full bg-[#146C38] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs"><MapPin className="h-3.5 w-3.5" />{venueOrLink}</span>
                        : null}
                    </div>
                    {event.message ? (
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 break-anywhere">
                        {event.message}
                      </p>
                    ) : null}
                    {event.type !== 'announcement' ? (
                      <p className="mt-2 text-xs font-semibold text-teal-700 dark:text-teal-300">
                        {present} present · {(event.attendance || []).length} marked
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {pageType === 'event' && event.type !== 'announcement' ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Users className="h-4 w-4" />}
                        onClick={() => setAttendanceEvent(event)}
                      >
                        Attendance
                      </Button>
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
        onClose={() => setCreateOpen(false)}
        title={newLabel}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={create} loading={busy} disabled={uploadingImage}>
              Create & email trainees
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label={titleLabel} required error={errors.title}>
            <input
              className={inputClass}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. How to present your work"
            />
          </Field>
          {pageType === 'announcement' ? <>
            <Field label="Date (Optional)">
              <input type="date" className={inputClass} value={announcementDate} onChange={(event) => setAnnouncementDate(event.target.value)} />
            </Field>
            <Field label="Time (Optional)">
              <input type="time" className={inputClass} value={announcementTime} onChange={(event) => setAnnouncementTime(event.target.value)} />
            </Field>
          </> : <>
            <Field label="Date" required error={errors.when}>
              <input type="date" className={inputClass} value={when.split('T')[0] || ''} onChange={(event) => setWhen(`${event.target.value}T${when.split('T')[1] || '09:00'}`)} />
            </Field>
            <Field label="Time" required>
              <input type="time" className={inputClass} value={when.split('T')[1] || ''} onChange={(event) => setWhen(`${when.split('T')[0] || ''}T${event.target.value}`)} />
            </Field>
          </>}
          {pageType !== 'announcement' ? <Field label={pageType === 'event' ? 'Location / Google Maps Link' : 'Meeting Link'} required={false}>
            <div className="relative">
              {pageType === 'event' ? <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /> : <Video className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />}
              <input className={`${inputClass} pl-10`} value={location} onChange={(event) => setLocation(event.target.value)} placeholder={pageType === 'event' ? 'Paste a Google Maps URL or enter a venue/address' : 'Paste meeting link'} />
            </div>
          </Field> : null}
          <Field label={pageType === 'announcement' ? 'Message / Description' : 'Description'} required error={errors.message}>
            <textarea
              className={`${inputClass} min-h-24`}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={pageType === 'announcement' ? 'Write your announcement' : 'Add details for trainees'}
            />
          </Field>
          <Field label={pageType === 'event' ? 'Event Picture (Square Crop)' : 'Optional Attachment / Image'} required={pageType === 'event'} error={errors.image}>
            <input type="file" accept="image/*" className={inputClass} aria-label={pageType === 'event' ? 'Choose event picture' : 'Choose optional image'} disabled={uploadingImage} onChange={async (event) => {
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
            {imagePreviewUrl ? <div className="mt-3 flex flex-wrap items-end gap-3"><img src={imagePreviewUrl} alt="Square event image preview" className={pageType === 'event' ? 'aspect-square w-40 rounded-xl border border-slate-200 object-cover sm:w-48 dark:border-slate-700' : 'mt-2 max-h-40 rounded-xl object-cover'} />{pageType === 'event' ? <Button type="button" size="sm" variant="secondary" onClick={() => { setImageUrl(''); setImagePreviewUrl(''); setPendingImage(null); }}>Remove image</Button> : null}</div> : null}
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

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this event?"
        message="Attendance and the points earned from this event will be removed."
        confirmLabel="Delete event"
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

export { pktDateTimeInput };
