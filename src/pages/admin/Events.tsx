import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, ExternalLink, Plus, Trash2, Users } from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  eventTypeEmoji,
  eventTypeLabel,
  formatDateTime,
  pktDateTimeInput,
  pktInputToIso,
} from '../../lib/format';
import type { AttendanceRow, EventItem, EventType } from '../../lib/types';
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
  { value: 'online_session', label: 'Online Session (Google Meet)' },
  { value: 'professional_visit', label: 'Professional Visit' },
  { value: 'in_person_workshop', label: 'In-Person Workshop / Meetup' },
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
  const [search, setSearch] = useState('');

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
        {['professional_visit', 'in_person_workshop'].includes(event.type) ? 'Gate-check mode: search, then tap Present or Absent.' : 'Present gives the trainee +1 point.'}
      </p>
      <input autoFocus className={`${inputClass} mb-3 min-h-12 text-base`} placeholder="Search trainee by name…" value={search} onChange={(event) => setSearch(event.target.value)} />
      <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
        {trainees.filter((t) => t.full_name.toLowerCase().includes(search.toLowerCase())).map((trainee) => (
          <li
            key={trainee.id}
            className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
          >
            <div className="min-w-0 flex-1">
              <span className="text-sm font-semibold">{trainee.full_name}</span>
              {event.absence_notices?.find((notice) => notice.trainee_id === trainee.id) ? (
                <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                  <span className="font-bold">Can’t attend note:</span>{' '}
                  {event.absence_notices.find((notice) => notice.trainee_id === trainee.id)?.reason}
                </p>
              ) : null}
            </div>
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

  const [type, setType] = useState<EventType>('online_session');
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  const [message, setMessage] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [recordingLink, setRecordingLink] = useState('');
  const [venue, setVenue] = useState('');
  const [mapLink, setMapLink] = useState('');
  const [activeTab, setActiveTab] = useState<'online' | 'physical'>('online');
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

  const isOnlineSession = (event: EventItem) => ['online_session', 'learning_session'].includes(event.type);
  const onlineEvents = events.filter(isOnlineSession);
  const physicalEvents = events.filter((event) => !isOnlineSession(event));
  const visibleEvents = activeTab === 'online' ? onlineEvents : physicalEvents;

  const create = async () => {
    const next: Record<string, string> = {};
    if (!title.trim()) next.title = 'Please enter a title.';
    if (!when) next.when = 'Please choose the date and time.';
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
        meetingLink,
        recordingLink,
        venue,
        mapLink,
      });
      toast.push('Event created and all trainees emailed.', 'success');
      setCreateOpen(false);
      setTitle('');
      setWhen('');
      setMessage('');
      setMeetingLink('');
      setRecordingLink('');
      setVenue('');
      setMapLink('');
      setType('online_session');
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
        subtitle="Sessions, talks, visits and announcements. Every trainee is emailed when you post one."
        action={
          <Button
            icon={<Plus className="h-5 w-5" />}
            onClick={() => {
              setType(activeTab === 'online' ? 'online_session' : 'professional_visit');
              setCreateOpen(true);
            }}
          >
            New event
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5 dark:bg-slate-800" role="tablist" aria-label="Event categories">
        {([
          { id: 'online', label: 'Online Sessions', count: onlineEvents.length },
          { id: 'physical', label: 'Physical Events', count: physicalEvents.length },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-xl px-3 py-2.5 text-sm font-bold transition ${
              activeTab === tab.id
                ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-900 dark:text-teal-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {tab.label} <span className="ml-1 text-xs opacity-70">{tab.count}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <Skeleton className="h-64" />
      ) : visibleEvents.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="h-7 w-7" />}
            title={activeTab === 'online' ? 'No online sessions yet' : 'No physical events yet'}
            description="Create an event to share its details with trainees."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleEvents.map((event) => {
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
                    {event.meeting_link ? (
                      <a href={event.meeting_link} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
                        <ExternalLink className="h-4 w-4" /> Google Meet link
                      </a>
                    ) : null}
                    {event.recording_link ? (
                      <a href={event.recording_link} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
                        <ExternalLink className="h-4 w-4" /> Recording / Slides
                      </a>
                    ) : null}
                    {event.venue ? (
                      <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Venue: {event.venue}</p>
                    ) : null}
                    {event.map_link ? (
                      <a href={event.map_link} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
                        <ExternalLink className="h-4 w-4" /> Google Maps
                      </a>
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
        title="New event"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={create} loading={busy}>
              Create & email trainees
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Type" required>
            <select
              className={inputClass}
              value={type}
              onChange={(event) => setType(event.target.value as EventType)}
            >
              {TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Title" required error={errors.title}>
            <input
              className={inputClass}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. How to present your work"
            />
          </Field>
          <Field label="Date and time (Asia/Karachi)" required error={errors.when}>
            <input
              type="datetime-local"
              className={inputClass}
              value={when}
              onChange={(event) => setWhen(event.target.value)}
            />
          </Field>
          {type === 'online_session' ? (
            <>
              <Field label="Google Meet link" required>
                <input
                  type="url"
                  className={inputClass}
                  value={meetingLink}
                  onChange={(event) => setMeetingLink(event.target.value)}
                  placeholder="https://meet.google.com/..."
                />
              </Field>
              <Field label="Recording / Slides link (optional)">
                <input
                  type="url"
                  className={inputClass}
                  value={recordingLink}
                  onChange={(event) => setRecordingLink(event.target.value)}
                  placeholder="https://..."
                />
              </Field>
            </>
          ) : null}
          {type === 'professional_visit' || type === 'in_person_workshop' ? (
            <>
              <Field label="Venue / Location" required>
                <input
                  className={inputClass}
                  value={venue}
                  onChange={(event) => setVenue(event.target.value)}
                  placeholder="Building, street, city"
                />
              </Field>
              <Field label="Google Maps link (optional)">
                <input
                  type="url"
                  className={inputClass}
                  value={mapLink}
                  onChange={(event) => setMapLink(event.target.value)}
                  placeholder="https://maps.google.com/..."
                />
              </Field>
            </>
          ) : null}
          <Field label="Message (optional)">
            <textarea
              className={`${inputClass} min-h-24`}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Link, location or anything trainees should know"
            />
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
