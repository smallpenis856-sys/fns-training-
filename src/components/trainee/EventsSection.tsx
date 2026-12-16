import { useEffect, useState } from 'react';
import { CalendarDays, Clock3, MapPin, Video, X } from 'lucide-react';
import type { EventItem } from '../../lib/types';
import { eventTypeEmoji, eventTypeLabel, formatEventDate, formatEventTime, getGoogleMapsUrl, whatsappLink } from '../../lib/format';
import { useAuth } from '../../contexts/AuthContext';
import { WhatsAppIcon } from '../WhatsAppIcon';
import { Card } from '../ui';
import { useScrollLock } from '../../lib/useScrollLock';

export function EventFeedCard({ event, highlighted = false }: { event: EventItem; highlighted?: boolean }) {
  const { profile, settings } = useAuth();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  useScrollLock(lightboxOpen);
  const isVisit = event.type === 'professional_visit';
  const isAnnouncement = event.type === 'announcement';
  const venueOrLink = isVisit ? event.location || event.venue || '' : !isAnnouncement ? event.meeting_link || event.location || '' : '';
  const dateLabel = isAnnouncement ? event.announcement_date ? formatEventDate(`${event.announcement_date}T00:00:00+05:00`) : '' : formatEventDate(event.starts_at);
  const timeLabel = isAnnouncement ? event.announcement_time ? formatEventTime(`2000-01-01T${event.announcement_time.slice(0, 5)}:00+05:00`) : '' : formatEventTime(event.starts_at);
  const venueIsUrl = /^https?:\/\//i.test(venueOrLink);
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (key: KeyboardEvent) => { if (key.key === 'Escape') setLightboxOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);
  return <>
    <Card id={`event-${event.id}`} className={`overflow-hidden p-0 ${highlighted ? 'ring-4 ring-teal-400 ring-offset-2' : ''}`}>
      {event.image_url ? <button type="button" onClick={() => setLightboxOpen(true)} className={isVisit ? 'block aspect-square w-full max-w-sm cursor-pointer overflow-hidden rounded-xl' : 'block w-full cursor-pointer'} aria-label={`View image for ${event.title}`}><img src={event.image_url} alt={event.title} className={isVisit ? 'h-full w-full object-cover' : 'max-h-72 w-full object-cover'} /></button> : null}
      <div className="p-5">
        <div className="flex flex-wrap items-center gap-2"><span className="text-lg" aria-hidden="true">{eventTypeEmoji(event.type)}</span><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{eventTypeLabel(event.type)}</span>
          {event.my_attendance === 'present' ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Present</span> : event.my_attendance === 'absent' ? <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">Absent</span> : null}</div>
        <h3 className="mt-2 break-words text-lg font-bold leading-snug text-gray-900 dark:text-slate-50 sm:text-xl">{event.title}</h3>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {dateLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><CalendarDays className="h-3.5 w-3.5" />{dateLabel}</span> : null}
          {timeLabel ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800 dark:bg-slate-800 dark:text-slate-200"><Clock3 className="h-3.5 w-3.5" />{timeLabel}</span> : null}
          {venueOrLink ? isVisit
            ? <a href={getGoogleMapsUrl(venueOrLink)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-[#146C38] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#11592E]"><MapPin className="h-3.5 w-3.5" />Click to open Maps</a>
            : venueIsUrl
              ? <a href={venueOrLink} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full break-all items-center gap-1.5 rounded-full bg-[#146C38] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#11592E]"><Video className="h-3.5 w-3.5" />{venueOrLink}</a>
              : <span className="inline-flex items-center gap-1.5 rounded-full bg-[#146C38] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs"><Video className="h-3.5 w-3.5" />{venueOrLink}</span>
            : null}
        </div>
        {event.message ? <div className="mt-3 rounded-xl border border-[#146C38]/35 bg-[#F2F9F4] p-4 text-sm text-gray-800 leading-relaxed whitespace-pre-line break-anywhere dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-slate-200">{event.message}</div> : null}
        <div className="mt-4 border-t border-gray-100 pt-3 dark:border-slate-800"><a href={whatsappLink(settings?.admin_whatsapp || '', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with event: ${event.title}`)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300"><WhatsAppIcon /> Ask about this on WhatsApp</a></div>
      </div>
    </Card>
    {lightboxOpen && event.image_url ? <div className="fixed inset-0 z-[120] flex h-dvh items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" aria-label={`${event.title} image`} onClick={() => setLightboxOpen(false)}>
      <button type="button" onClick={() => setLightboxOpen(false)} className="absolute right-4 top-4 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label="Close image"><X className="h-6 w-6" /></button>
      <img src={event.image_url} alt={event.title} onClick={(eventClick) => eventClick.stopPropagation()} className="max-h-[88dvh] max-w-[95vw] object-contain" />
    </div> : null}
  </>;
}
