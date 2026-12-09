import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { CalendarDays, CalendarPlus, ExternalLink, MapPin, MessageCircle, Video } from 'lucide-react';
import type { EventItem } from '../../lib/types';
import { eventTypeEmoji, eventTypeLabel, formatDateTime } from '../../lib/format';
import { apiSend } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, EmptyState, Field, Modal, inputClass } from '../ui';
import { useAuth } from '../../contexts/AuthContext';
import { whatsappLink } from '../../lib/format';

const ONLINE_TYPES = ['online_session', 'learning_session'];
const JOIN_EARLY_MS = 30 * 60 * 1000;

function toIcsDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeIcs(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function downloadCalendarReminder(event: EventItem) {
  const start = new Date(event.starts_at);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const location = event.venue || '';
  const eventUrl = event.meeting_link || event.map_link || '';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Online Internship Program//Events//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:internship-event-${event.id}@fns-training`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    `DESCRIPTION:${escapeIcs([event.message || '', eventUrl].filter(Boolean).join('\n'))}`,
    `LOCATION:${escapeIcs(location)}`,
    eventUrl ? `URL:${eventUrl}` : '',
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcs(`Reminder: ${event.title} starts in 30 minutes`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'event'}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function EventsSection({
  events,
  now,
  onChanged,
}: {
  events: EventItem[];
  now: number;
  onChanged: () => void | Promise<void>;
}) {
  const toast = useToast();
  const { profile } = useAuth();
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const upcoming = useMemo(
    () => events
      .filter((event) => new Date(event.starts_at).getTime() >= now - 12 * 60 * 60 * 1000)
      .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()),
    [events, now]
  );
  const onlineEvents = upcoming.filter((event) => ONLINE_TYPES.includes(event.type));
  const physicalEvents = upcoming.filter((event) => !ONLINE_TYPES.includes(event.type));
  const eligibleEvents = upcoming.filter((event) => event.type !== 'announcement');
  const selectedEvent = eligibleEvents.find((event) => event.id === selectedEventId) || null;

  const saveNotice = async () => {
    if (!selectedEvent || !reason.trim()) return;
    setSaving(true);
    try {
      await apiSend('/api/events?action=absence-notice', 'POST', {
        eventId: selectedEvent.id,
        reason: reason.trim(),
      });
      toast.push('Your note was sent to the Admin Officer.', 'success');
      setNoticeOpen(false);
      setReason('');
      await onChanged();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not send your note.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const absenceAction = (event: EventItem) => (
    <div className="mt-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
      {event.my_absence_notice ? (
        <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-bold text-emerald-700 dark:text-emerald-300">Note sent to Admin:</span>{' '}
          {event.my_absence_notice.reason}
        </p>
      ) : null}
      <Button
        size="sm"
        variant="secondary"
        icon={<MessageCircle className="h-4 w-4" />}
        onClick={() => {
          setSelectedEventId(event.id);
          setReason(event.my_absence_notice?.reason || '');
          setNoticeOpen(true);
        }}
      >
        {event.my_absence_notice ? 'Edit note' : "Can't Attend?"}
      </Button>
    </div>
  );

  const heading = (title: string, icon: ReactNode) => (
    <div className="mb-4 flex items-center gap-2">
      {icon}
      <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">{title}</h2>
    </div>
  );

  return (
    <div className="space-y-5">
      <Card className="p-5">
        {heading('Online Sessions', <Video className="h-5 w-5 text-teal-600" />)}
        {onlineEvents.length === 0 ? (
          <EmptyState title="No upcoming online sessions" description="Your Admin Officer will post meeting details here." />
        ) : (
          <ul className="space-y-3">
            {onlineEvents.map((event) => {
              const msToStart = new Date(event.starts_at).getTime() - now;
              const joinReady = msToStart <= JOIN_EARLY_MS;
              const startingSoon = msToStart > 0 && joinReady;
              return (
                <li key={event.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span aria-hidden="true">{eventTypeEmoji(event.type)}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {eventTypeLabel(event.type)}
                    </span>
                    {startingSoon ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">Starting Soon</span>
                    ) : msToStart <= 0 ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Live / Started</span>
                    ) : null}
                    {event.my_attendance === 'present' ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Present</span>
                    ) : event.my_attendance === 'absent' ? (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">Absent</span>
                    ) : null}
                  </div>
                  <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">{event.title}</h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{formatDateTime(event.starts_at)}</p>
                  <a href={whatsappLink('', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with event: ${event.title}`)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"><MessageCircle className="h-3.5 w-3.5" /> Ask About This</a>
                  {event.message ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300 break-anywhere">{event.message}</p> : null}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {event.meeting_link ? (
                      joinReady ? (
                        <a href={event.meeting_link} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-bold text-white hover:bg-teal-700">
                          <Video className="h-4 w-4" /> Join Session
                        </a>
                      ) : (
                        <Button size="sm" disabled icon={<Video className="h-4 w-4" />}>Join Session</Button>
                      )
                    ) : null}
                    {event.recording_link ? (
                      <a href={event.recording_link} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                        <ExternalLink className="h-4 w-4" /> Recording / Slides
                      </a>
                    ) : null}
                  </div>
                  {absenceAction(event)}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card className="p-5">
        {heading('Upcoming Physical Events', <MapPin className="h-5 w-5 text-teal-600" />)}
        {physicalEvents.length === 0 ? (
          <EmptyState title="No upcoming physical events" description="Your Admin Officer will post visit, workshop and announcement details here." />
        ) : (
          <ul className="space-y-3">
            {physicalEvents.map((event) => {
              const mapUrl = event.map_link || (event.venue ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venue)}` : null);
              return (
                <li key={event.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span aria-hidden="true">{eventTypeEmoji(event.type)}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{eventTypeLabel(event.type)}</span>
                    {event.my_attendance === 'present' ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Present</span>
                    ) : event.my_attendance === 'absent' ? (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">Absent</span>
                    ) : null}
                  </div>
                  <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">{event.title}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400"><CalendarDays className="h-4 w-4" />{formatDateTime(event.starts_at)}</p>
                  {event.venue ? <p className="mt-2 flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{event.venue}</p> : null}
                  <a href={whatsappLink('', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with event: ${event.title}`)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"><MessageCircle className="h-3.5 w-3.5" /> Ask About This</a>
                  {event.message ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300 break-anywhere">{event.message}</p> : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {mapUrl ? <a href={mapUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"><MapPin className="h-4 w-4" /> Open in Maps</a> : null}
                    <Button size="sm" variant="secondary" icon={<CalendarPlus className="h-4 w-4" />} onClick={() => downloadCalendarReminder(event)}>Add calendar reminder</Button>
                  </div>
                  {event.type !== 'announcement' ? absenceAction(event) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Modal
        open={noticeOpen}
        onClose={() => setNoticeOpen(false)}
        title="Can't attend?"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setNoticeOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={() => void saveNotice()} loading={saving} disabled={!reason.trim()}>Send to Admin Officer</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Select event" required>
            <select
              className={inputClass}
              value={selectedEventId ?? ''}
              onChange={(e) => {
                const id = Number(e.target.value);
                setSelectedEventId(id);
                setReason(eligibleEvents.find((event) => event.id === id)?.my_absence_notice?.reason || '');
              }}
            >
              {eligibleEvents.map((event) => <option key={event.id} value={event.id}>{event.title} — {formatDateTime(event.starts_at)}</option>)}
            </select>
          </Field>
          <Field label="Why can't you attend? (one line)" required>
            <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value.replace(/\s+/g, ' ').slice(0, 180))} maxLength={180} placeholder="e.g. I have a medical appointment." />
          </Field>
          <p className="text-xs text-slate-500 dark:text-slate-400">Your note will be shown to the Admin Officer when they mark attendance. Attendance will still be recorded by the Admin Officer.</p>
        </div>
      </Modal>
    </div>
  );
}
