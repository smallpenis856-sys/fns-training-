import { useEffect, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import type { EventItem } from '../../lib/types';
import { eventTypeEmoji, eventTypeLabel, formatDateTime, whatsappLink } from '../../lib/format';
import { useAuth } from '../../contexts/AuthContext';
import { WhatsAppIcon } from '../WhatsAppIcon';
import { Card } from '../ui';
import { useScrollLock } from '../../lib/useScrollLock';

export function EventFeedCard({ event, highlighted = false }: { event: EventItem; highlighted?: boolean }) {
  const { profile, settings } = useAuth();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  useScrollLock(lightboxOpen);
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (key: KeyboardEvent) => { if (key.key === 'Escape') setLightboxOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);
  return <>
    <Card id={`event-${event.id}`} className={`overflow-hidden p-0 ${highlighted ? 'ring-4 ring-teal-400 ring-offset-2' : ''}`}>
      {event.image_url ? <button type="button" onClick={() => setLightboxOpen(true)} className="block w-full cursor-pointer" aria-label={`View image for ${event.title}`}><img src={event.image_url} alt={event.title} className="max-h-72 w-full object-cover" /></button> : null}
      <div className="p-5">
        <div className="flex flex-wrap items-center gap-2"><span className="text-lg" aria-hidden="true">{eventTypeEmoji(event.type)}</span><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{eventTypeLabel(event.type)}</span>
          {event.my_attendance === 'present' ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Present</span> : event.my_attendance === 'absent' ? <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">Absent</span> : null}</div>
        <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">{event.title}</h3>
        <a href={whatsappLink(settings?.admin_whatsapp || '', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with event: ${event.title}`)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:text-emerald-300"><WhatsAppIcon /> Ask about this on WhatsApp</a>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400"><MapPin className="h-4 w-4" />{event.location || event.venue ? `${event.location || event.venue} · ` : ''}{formatDateTime(event.starts_at)}</p>
        {event.meeting_link ? <a href={event.meeting_link} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-10 items-center rounded-xl bg-teal-600 px-3 text-sm font-semibold text-white hover:bg-teal-700">Join session</a> : null}
        {event.message ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300 break-anywhere">{event.message}</p> : null}
      </div>
    </Card>
    {lightboxOpen && event.image_url ? <div className="fixed inset-0 z-[120] flex h-dvh items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" aria-label={`${event.title} image`} onClick={() => setLightboxOpen(false)}>
      <button type="button" onClick={() => setLightboxOpen(false)} className="absolute right-4 top-4 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label="Close image"><X className="h-6 w-6" /></button>
      <img src={event.image_url} alt={event.title} onClick={(eventClick) => eventClick.stopPropagation()} className="max-h-[88dvh] max-w-[95vw] object-contain" />
    </div> : null}
  </>;
}
