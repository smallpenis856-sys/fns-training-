import { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { CalendarDays, Check, Clock3, MapPin, Pin, Video, X, XCircle } from 'lucide-react';
import type { EventItem } from '../../lib/types';
import { eventTypeEmoji, eventTypeLabel, formatEventDate, formatEventTime, getGoogleMapsUrl, whatsappLink } from '../../lib/format';
import { useAuth } from '../../contexts/AuthContext';
import { WhatsAppIcon } from '../WhatsAppIcon';
import { Card } from '../ui';
import { FormattedText } from '../FormattedText';
import { useScrollLock } from '../../lib/useScrollLock';

export function EventFeedCard({ event, highlighted = false, pendingFeedback = false, openFeedback = false }: { event: EventItem; highlighted?: boolean; pendingFeedback?: boolean; openFeedback?: boolean }) {
  const { profile, settings } = useAuth();
  const toast = useToast();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [attended, setAttended] = useState(true);
  const [comment, setComment] = useState('');
  const [comments, setComments] = useState<Array<{ id: string; trainee_name: string; attended: boolean; comment: string; created_at: string }>>([]);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [localRsvp, setLocalRsvp] = useState<{ eventId: number; status: 'going' | 'not_going' | null } | null>(null);
  const isVisit = event.type === 'professional_visit';
  const rsvp = localRsvp?.eventId === event.id ? localRsvp.status : event.my_rsvp || null;
  const isUpcomingVisit = isVisit && new Date(event.starts_at).getTime() > Date.now();
  const [savingRsvp, setSavingRsvp] = useState(false);
  const saveRsvp = async (status: 'going' | 'not_going') => {
    const previous = rsvp;
    setLocalRsvp({ eventId: event.id, status });
    setSavingRsvp(true);
    try { await apiSend('/api/events?action=rsvp', 'POST', { eventId: event.id, status }); }
    catch (error) { setLocalRsvp({ eventId: event.id, status: previous }); toast.push(error instanceof Error ? error.message : 'Could not save your RSVP.', 'error'); }
    finally { setSavingRsvp(false); }
  };
  useScrollLock(lightboxOpen || feedbackOpen);
  useEffect(() => { if (openFeedback && pendingFeedback) setFeedbackOpen(true); }, [openFeedback, pendingFeedback]);
  useEffect(() => {
    if (!event.feedback_enabled) return;
    void apiGet<{ comments: typeof comments }>(`/api/events?action=feedback&eventId=${event.id}`).then((result) => setComments(result.comments)).catch(() => {});
  }, [event.feedback_enabled, event.id]);
  const submitFeedback = async () => {
    setFeedbackBusy(true); setFeedbackError('');
    try {
      const result = await apiSend<{ feedback: (typeof comments)[number] }>(`/api/events?action=feedback&eventId=${event.id}`, 'POST', { event_id: event.id, attended, comment });
      setComments((current) => [result.feedback, ...current]); setComment(''); setFeedbackOpen(false);
      window.dispatchEvent(new Event('event-feedback-submitted'));
      toast.push('Feedback submitted.', 'success');
    } catch (error) { setFeedbackError(error instanceof Error ? error.message : 'Could not submit feedback.'); }
    finally { setFeedbackBusy(false); }
  };
  const isAnnouncement = event.type === 'announcement';
  const venueOrLink = isVisit ? event.location || event.venue || '' : !isAnnouncement ? event.meeting_link || event.location || '' : '';
  const dateLabel = isAnnouncement ? event.announcement_date ? formatEventDate(`${event.announcement_date}T00:00:00+05:00`) : '' : formatEventDate(event.starts_at);
  const timeLabel = isAnnouncement ? event.announcement_time ? formatEventTime(`2000-01-01T${event.announcement_time.slice(0, 5)}:00+05:00`) : '' : formatEventTime(event.starts_at);
  const venueIsUrl = /^https?:\/\//i.test(venueOrLink);
  const isPast = !isAnnouncement && new Date(event.starts_at).getTime() < Date.now();
  const meetingButtonClass = 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition sm:w-auto';
  const meetingActiveClass = `${meetingButtonClass} bg-[#146C38] text-white active:scale-[0.99]`;
  const meetingDisabledClass = `${meetingButtonClass} cursor-not-allowed bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400`;
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (key: KeyboardEvent) => { if (key.key === 'Escape') setLightboxOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);
  return <>
    <Card id={`event-${event.id}`} className={`overflow-hidden p-0 ${highlighted ? 'ring-4 ring-teal-400 ring-offset-2' : ''}`}>
      {event.image_url ? <button type="button" onClick={() => setLightboxOpen(true)} className="block aspect-square w-full max-w-sm cursor-pointer overflow-hidden rounded-xl bg-gray-100" aria-label={`View image for ${event.title}`}><img src={event.image_url} alt={event.title} className="h-full w-full object-cover" /></button> : null}
      <div className="p-5">
        <div className="flex flex-wrap items-center gap-2"><span className="text-lg" aria-hidden="true">{eventTypeEmoji(event.type)}</span><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{eventTypeLabel(event.type)}</span>{isAnnouncement && event.is_pinned ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#146C38]"><Pin className="h-3 w-3" />Pinned</span> : null}
          {event.my_attendance === 'present' ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Present</span> : event.my_attendance === 'absent' ? <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">Absent</span> : null}</div>
        <h3 className="mt-2 break-words text-lg font-bold leading-snug text-gray-900 dark:text-slate-50 sm:text-xl">{event.title}</h3>
        {event.speaker_name && ['learning_session', 'workshop_other'].includes(event.type) ? <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Session taken by: <span className="font-semibold">{event.speaker_name}</span></p> : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {dateLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><CalendarDays className="h-3.5 w-3.5" />{dateLabel}</span> : null}
          {timeLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><Clock3 className="h-3.5 w-3.5" />{timeLabel}</span> : null}
          {venueOrLink && isVisit ? isPast ? <button type="button" disabled aria-disabled="true" className={meetingDisabledClass}><MapPin className="h-4 w-4" />Click to open Maps</button> : <a href={getGoogleMapsUrl(venueOrLink)} target="_blank" rel="noopener noreferrer" className={meetingActiveClass}><MapPin className="h-4 w-4" />Click to open Maps</a> : null}
          {!isVisit && event.meeting_link ? isPast ? <button type="button" disabled aria-disabled="true" className={meetingDisabledClass}><Video className="h-4 w-4" />Join Meeting</button> : <a href={event.meeting_link} target="_blank" rel="noopener noreferrer" className={meetingActiveClass}><Video className="h-4 w-4" />Join Meeting</a> : null}
          {!isVisit && !event.meeting_link && venueIsUrl ? isPast ? <button type="button" disabled aria-disabled="true" className={meetingDisabledClass}><Video className="h-4 w-4" />Join Meeting</button> : <a href={venueOrLink} target="_blank" rel="noopener noreferrer" className={meetingActiveClass}><Video className="h-4 w-4" />Join Meeting</a> : null}
          {!isVisit && venueOrLink && !venueIsUrl && !event.meeting_link ? <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-xs ${isPast ? 'cursor-not-allowed bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400' : 'bg-[#146C38] text-white'}`}><Video className="h-4 w-4" />{venueOrLink}</span> : null}
        </div>
        {event.message ? <div className="mt-3 rounded-xl border border-[#146C38]/35 bg-[#F2F9F4] p-4 text-sm text-gray-800 leading-relaxed whitespace-pre-line break-anywhere dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-slate-200"><FormattedText>{event.message}</FormattedText></div> : null}
        {isUpcomingVisit ? <div className="mt-4 grid grid-cols-2 gap-2" aria-label="Event RSVP">
          <button type="button" disabled={savingRsvp} onClick={() => void saveRsvp('going')} aria-pressed={rsvp === 'going'} className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.99] ${rsvp === 'going' ? 'bg-[#146C38] text-white' : 'border border-emerald-200 bg-white text-[#146C38] hover:bg-emerald-50 dark:bg-slate-900'}`}><Check className="h-4 w-4" />Going</button>
          <button type="button" disabled={savingRsvp} onClick={() => void saveRsvp('not_going')} aria-pressed={rsvp === 'not_going'} className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.99] ${rsvp === 'not_going' ? 'bg-[#DC2626] text-white' : 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 dark:bg-slate-900'}`}><XCircle className="h-4 w-4" />Not Going</button>
        </div> : null}
        {event.feedback_enabled ? <section className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800" aria-label="Feedback comments">
          <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Feedback Comments</h4>{pendingFeedback ? <button type="button" onClick={() => { setFeedbackOpen(true); setAttended(true); }} className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800">Share feedback</button> : null}</div>
          {comments.length ? <ul className="mt-3 space-y-3">{comments.map((item) => <li key={item.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.trainee_name}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${item.attended ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{item.attended ? 'Attended' : 'Could not attend'}</span><time className="ml-auto text-[10px] text-slate-500">{new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }).format(new Date(item.created_at))}</time></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-300">{item.comment}</p></li>)}</ul> : <p className="mt-2 text-xs text-slate-500">No feedback yet.</p>}
        </section> : null}
        <div className="mt-4 border-t border-gray-100 pt-3 dark:border-slate-800"><a href={whatsappLink(settings?.admin_whatsapp || '', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with event: ${event.title}`)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition active:scale-[0.99] dark:bg-emerald-950/40 dark:text-emerald-300 sm:w-auto"><WhatsAppIcon /> Ask about this on WhatsApp</a></div>
      </div>
    </Card>
    {feedbackOpen ? <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={`Feedback for ${event.title}`}><div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900"><div className="flex items-start justify-between gap-3"><h3 className="text-lg font-bold text-slate-900 dark:text-white">How was {event.title}?</h3><button type="button" onClick={() => setFeedbackOpen(false)} aria-label="Close feedback" className="text-xl text-slate-500">×</button></div><div className="mt-4 grid grid-cols-2 gap-2"><button type="button" onClick={() => setAttended(true)} aria-pressed={attended} className={`rounded-lg border p-2 text-xs font-semibold ${attended ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200'}`}>I attended this event</button><button type="button" onClick={() => setAttended(false)} aria-pressed={!attended} className={`rounded-lg border p-2 text-xs font-semibold ${!attended ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200'}`}>I could not attend</button></div><label className="mt-4 block text-sm font-semibold text-slate-700 dark:text-slate-200">Your comment<textarea required maxLength={5000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={attended ? 'Share your thoughts about the event…' : 'Briefly share why you could not attend…'} className="mt-1 min-h-28 w-full rounded-xl border border-slate-300 p-3 text-sm dark:border-slate-700 dark:bg-slate-800" /></label>{feedbackError ? <p role="alert" className="mt-2 text-sm text-rose-600">{feedbackError}</p> : null}<button type="button" disabled={feedbackBusy || !comment.trim()} onClick={() => void submitFeedback()} className="mt-4 w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{feedbackBusy ? 'Submitting…' : 'Submit Feedback'}</button></div></div> : null}
    {lightboxOpen && event.image_url ? <div className="fixed inset-0 z-[120] flex h-dvh items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" aria-label={`${event.title} image`} onClick={() => setLightboxOpen(false)}>
      <button type="button" onClick={() => setLightboxOpen(false)} className="absolute right-4 top-4 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label="Close image"><X className="h-6 w-6" /></button>
      <img src={event.image_url} alt={event.title} onClick={(eventClick) => eventClick.stopPropagation()} className="aspect-square w-[min(90vw,88dvh)] max-w-3xl rounded-xl object-cover" />
    </div> : null}
  </>;
}
