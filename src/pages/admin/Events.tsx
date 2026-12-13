import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Plus, Trash2, Users } from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  eventTypeEmoji,
  eventTypeLabel,
  formatDateTime,
  pktDateTimeInput,
  pktInputToIso,
} from '../../lib/format';
import type { AttendanceRow, EventItem, EventType } from '../../lib/types';
import { uploadEventImage } from '../../lib/upload';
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

const TYPES: { value: EventType; label: string }[] = [
  { value: 'learning_session', label: 'Learning Session (~30 min)' },
  { value: 'public_speaking_talk', label: 'Public Speaking Talk (30-60 min)' },
  { value: 'professional_visit', label: 'Professional Visit' },
  { value: 'workshop_other', label: 'Workshop / Other Session' },
  { value: 'announcement', label: 'Announcement (no attendance)' },
];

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

export default function Events() {
  const toast = useToast();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [trainees, setTrainees] = useState<TraineeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [attendanceEvent, setAttendanceEvent] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState<EventItem | null>(null);
  const [busy, setBusy] = useState(false);

  const [type, setType] = useState<EventType>('learning_session');
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  const [message, setMessage] = useState('');
  const [location, setLocation] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [recipientIds, setRecipientIds] = useState<string[]>([]);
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
    if (!when) next.when = 'Please choose the date and time.';
    if (!message.trim()) next.message = 'Please enter a description.';
    if (type === 'professional_visit' && !imageUrl) next.image = 'Please upload an event picture.';
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setBusy(true);
    try {
      await apiSend('/api/events', 'POST', {
        type,
        title,
        startsAt: pktInputToIso(when),
        message,
        imageUrl,
        location,
        recipientIds,
      });
      toast.push('Post created and recipients emailed.', 'success');
      setCreateOpen(false);
      setTitle('');
      setWhen('');
      setMessage('');
      setLocation('');
      setImageUrl('');
      setImagePreviewUrl('');
      setRecipientIds([]);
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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Events & attendance"
        action={
          <Button icon={<Plus className="h-5 w-5" />} onClick={() => setCreateOpen(true)}>
            New event
          </Button>
        }
      />

      {loading ? (
        <Skeleton className="h-64" />
      ) : events.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="h-7 w-7" />}
            title="No events yet"
            description="Create a learning session, talk, visit or announcement."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {events.map((event) => {
            const present = (event.attendance || []).filter((a) => a.status === 'present').length;
            return (
              <Card key={event.id} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span aria-hidden="true">{eventTypeEmoji(event.type)}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {eventTypeLabel(event.type)}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                      {event.title}
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {formatDateTime(event.starts_at)}
                    </p>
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
                    {event.type !== 'announcement' ? (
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
        title={type === 'professional_visit' ? 'New Event' : type === 'announcement' ? 'New Announcement' : 'New Session'}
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
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TYPES.map((item) => <button key={item.value} type="button" onClick={() => setType(item.value)} className={`rounded-xl border px-3 py-2 text-sm font-semibold ${type === item.value ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-200' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>{item.value === 'professional_visit' ? 'New Event' : item.value === 'announcement' ? 'New Announcement' : item.value === 'learning_session' ? 'New Session' : item.label}</button>)}
          </div>
          <Field label="Title" required error={errors.title}>
            <input
              className={inputClass}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. How to present your work"
            />
          </Field>
          <Field label="Event Date" required error={errors.when}>
            <input type="date" className={inputClass} value={when.split('T')[0] || ''} onChange={(event) => setWhen(`${event.target.value}T${when.split('T')[1] || '09:00'}`)} />
          </Field>
          <Field label="Event Time" required>
            <input type="time" className={inputClass} value={when.split('T')[1] || ''} onChange={(event) => setWhen(`${when.split('T')[0] || ''}T${event.target.value}`)} />
          </Field>
          <Field label={type === 'professional_visit' ? 'Event Picture / Image' : 'Cover Image (optional)'} required={type === 'professional_visit'} error={errors.image}>
            <input type="file" accept="image/*" className={inputClass} disabled={uploadingImage} onChange={async (event) => {
              const file = event.target.files?.[0]; if (!file) return;
              if (!file.type.startsWith('image/')) { setErrors((prev) => ({ ...prev, image: 'Choose a valid image.' })); return; }
              setUploadingImage(true);
              try { const uploaded = await uploadEventImage(file, () => {}); setImageUrl(uploaded.publicUrl); setImagePreviewUrl(uploaded.viewUrl); setErrors((prev) => ({ ...prev, image: '' })); }
              catch (err) { setErrors((prev) => ({ ...prev, image: err instanceof Error ? err.message : 'Image upload failed.' })); }
              finally { setUploadingImage(false); }
            }} />
            {imagePreviewUrl ? <img src={imagePreviewUrl} alt="Event preview" className="mt-2 max-h-40 rounded-xl object-cover" /> : null}
          </Field>
          {type !== 'announcement' ? <Field label={type === 'professional_visit' ? 'Link / Location' : 'Link / Location'}>
            <input className={inputClass} value={location} onChange={(event) => setLocation(event.target.value)} />
          </Field> : null}
          <Field label="Description / Message" required error={errors.message}>
            <textarea
              className={`${inputClass} min-h-24`}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Link, location or anything trainees should know"
            />
          </Field>
          <Field label="Send To">
            <div className="max-h-40 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              {trainees.map((trainee) => {
                const selected = recipientIds.length === 0 || recipientIds.includes(trainee.id);
                return <label key={trainee.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected} onChange={(event) => {
                  const current = recipientIds.length === 0 ? trainees.map((item) => item.id) : recipientIds;
                  const next = event.target.checked ? [...current, trainee.id] : current.filter((id) => id !== trainee.id);
                  setRecipientIds(next.length === trainees.length ? [] : next);
                }} />{trainee.full_name}</label>;
              })}
            </div>
          </Field>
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
