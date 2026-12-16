import { useEffect, useState } from 'react';
import { apiSend } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { CalendarDays, Check, Clock3, MapPin, Pin, Video, X, XCircle } from 'lucide-react';
import type { EventItem } from '../../lib/types';
import { eventTypeEmoji, eventTypeLabel, formatEventDate, formatEventTime, getGoogleMapsUrl, whatsappLink } from '../../lib/format';
import { isPastEvent } from '../../lib/taskStatus';
import { useAuth } from '../../contexts/AuthContext';
import { WhatsAppIcon } from '../WhatsAppIcon';
import { Card } from '../ui';
import { FormattedText } from '../FormattedText';
import { useScrollLock } from '../../lib/useScrollLock';

export function EventFeedCard({ event, now, highlighted = false }: { event: EventItem; now: number; highlighted?: boolean }) {
  const { profile, settings } = useAuth();
  const toast = useToast();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [localRsvp, setLocalRsvp] = useState<{ eventId: number; status: 'going' | 'not_going' | null } | null>(null);
  const isVisit = event.type === 'professional_visit';
  const isSessionOrSpeech = ['learning_session', 'workshop_other', 'public_speaking_talk'].includes(event.type);
  const isPastSessionOrSpeech = isSessionOrSpeech && isPastEvent(event, now);
  const rsvp = localRsvp?.eventId === event.id ? localRsvp.status : event.my_rsvp || null;
  const isUpcomingVisit = isVisit && new Date(event.starts_at).getTime() > now;
  const [savingRsvp, setSavingRsvp] = useState(false);
  const saveRsvp = async (status: 'going' | 'not_going') => {
    const previous = rsvp;
    setLocalRsvp({ eventId: event.id, status });
    setSavingRsvp(true);
    try { await apiSend('/api/events?action=rsvp', 'POST', { eventId: event.id, status }); }
    catch (error) { setLocalRsvp({ eventId: event.id, status: previous }); toast.push(error instanceof Error ? error.message : 'Could not save your RSVP.', 'error'); }
    finally { setSavingRsvp(false); }
  };
  useScrollLock(lightboxOpen);
  const isAnnouncement = event.type === 'announcement';
  const venueOrLink = isVisit ? event.location || event.venue || '' : !isAnnouncement ? event.meeting_link || event.location || '' : '';
  const dateLabel = isAnnouncement ? event.announcement_date ? formatEventDate(`${event.announcement_date}T00:00:00+05:00`) : '' : formatEventDate(event.starts_at);
  const timeLabel = isAnnouncement ? event.announcement_time ? formatEventTime(`2000-01-01T${event.announcement_time.slice(0, 5)}:00+05:00`) : '' : formatEventTime(event.starts_at);
  const venueIsUrl = /^https?:\/\//i.test(venueOrLink);
  const joinMeetingUrl = event.meeting_link || (venueIsUrl ? venueOrLink : '');
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (key: KeyboardEvent) => { if (key.key === 'Escape') setLightboxOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);
  return <>
    <Card id={`event-${event.id}`} className={`overflow-hidden border border-gray-200/80 p-0 dark:border-slate-700 ${highlighted ? 'ring-4 ring-teal-400 ring-offset-2' : ''}`}>
      {event.image_url ? <button type="button" onClick={() => setLightboxOpen(true)} className="block aspect-square w-full max-w-sm cursor-pointer overflow-hidden rounded-xl bg-gray-100" aria-label={`View image for ${event.title}`}><img src={event.image_url} alt={event.title} className="h-full w-full object-cover" /></button> : null}
      <div className="p-5">
        <div className="flex flex-wrap items-center gap-2"><span className="text-lg" aria-hidden="true">{eventTypeEmoji(event.type)}</span><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{eventTypeLabel(event.type)}</span>{isAnnouncement && event.is_pinned ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#146C38]"><Pin className="h-3 w-3" />Pinned</span> : null}
          {event.my_attendance === 'present' ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Present</span> : event.my_attendance === 'absent' ? <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">Absent</span> : null}</div>
        <h3 className="mt-2 break-words text-lg font-bold leading-snug text-gray-900 dark:text-slate-50 sm:text-xl">{event.title}</h3>
        {event.speaker_name && ['learning_session', 'workshop_other'].includes(event.type) ? <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Session taken by: <span className="font-semibold">{event.speaker_name}</span></p> : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {dateLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><CalendarDays className="h-3.5 w-3.5" />{dateLabel}</span> : null}
          {timeLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><Clock3 className="h-3.5 w-3.5" />{timeLabel}</span> : null}
          {venueOrLink && isVisit ? <a href={getGoogleMapsUrl(venueOrLink)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#146C38] px-4 py-2.5 text-sm font-medium text-white transition active:scale-[0.99] sm:w-auto"><MapPin className="h-4 w-4" />Click to open Maps</a> : null}
          {!isVisit && joinMeetingUrl && isPastSessionOrSpeech ? <button type="button" disabled aria-disabled="true" className="pointer-events-none inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-gray-300 bg-gray-200 px-4 py-2.5 text-sm font-medium text-gray-500 opacity-80 sm:w-auto"><Video className="h-4 w-4" />Join Meeting</button> : null}
          {!isVisit && joinMeetingUrl && !isPastSessionOrSpeech ? <a href={joinMeetingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#146C38] px-4 py-2.5 text-sm font-medium text-white transition active:scale-[0.99] sm:w-auto"><Video className="h-4 w-4" />Join Meeting</a> : null}
          {!isVisit && venueOrLink && !venueIsUrl && !event.meeting_link ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#146C38] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs"><Video className="h-3.5 w-3.5" />{venueOrLink}</span> : null}
        </div>
        {event.message ? <div className="mt-3 mb-3 rounded-xl border border-[#146C38]/35 bg-[#F2F9F4] p-3.5 sm:p-4 text-sm text-gray-800 leading-relaxed whitespace-pre-line break-words dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-slate-200"><FormattedText>{event.message}</FormattedText></div> : null}
        {isUpcomingVisit ? <div className="mt-4 grid grid-cols-2 gap-2" aria-label="Event RSVP">
          <button type="button" disabled={savingRsvp} onClick={() => void saveRsvp('going')} aria-pressed={rsvp === 'going'} className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.99] ${rsvp === 'going' ? 'bg-[#146C38] text-white' : 'border border-emerald-200 bg-white text-[#146C38] hover:bg-emerald-50 dark:bg-slate-900'}`}><Check className="h-4 w-4" />Going</button>
          <button type="button" disabled={savingRsvp} onClick={() => void saveRsvp('not_going')} aria-pressed={rsvp === 'not_going'} className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.99] ${rsvp === 'not_going' ? 'bg-[#DC2626] text-white' : 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 dark:bg-slate-900'}`}><XCircle className="h-4 w-4" />Not Going</button>
        </div> : null}
        <div className="mt-4 border-t border-gray-100 pt-3 dark:border-slate-800"><a href={whatsappLink(settings?.admin_whatsapp || '', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with event: ${event.title}`)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition active:scale-[0.99] dark:bg-emerald-950/40 dark:text-emerald-300 sm:w-auto"><WhatsAppIcon /> Ask about this on WhatsApp</a></div>
      </div>
    </Card>
    {lightboxOpen && event.image_url ? <div className="fixed inset-0 z-[120] flex h-dvh items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" aria-label={`${event.title} image`} onClick={() => setLightboxOpen(false)}>
      <button type="button" onClick={() => setLightboxOpen(false)} className="absolute right-4 top-4 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label="Close image"><X className="h-6 w-6" /></button>
      <img src={event.image_url} alt={event.title} onClick={(eventClick) => eventClick.stopPropagation()} className="aspect-square w-[min(90vw,88dvh)] max-w-3xl rounded-xl object-cover" />
    </div> : null}
  </>;
}
