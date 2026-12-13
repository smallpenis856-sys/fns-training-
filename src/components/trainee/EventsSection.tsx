import { CalendarDays, MapPin } from 'lucide-react';
import type { EventItem } from '../../lib/types';
import { eventTypeEmoji, eventTypeLabel, formatDateTime, whatsappLink } from '../../lib/format';
import { useAuth } from '../../contexts/AuthContext';
import { WhatsAppIcon } from '../WhatsAppIcon';
import { Card } from '../ui';

export function EventFeedCard({ event }: { event: EventItem }) {
  const { profile, settings } = useAuth();
  return (
    <Card className="overflow-hidden p-0">
      {event.image_url ? <img src={event.image_url} alt="" className="max-h-72 w-full object-cover" /> : null}
      <div className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg" aria-hidden="true">{eventTypeEmoji(event.type)}</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{eventTypeLabel(event.type)}</span>
        {event.my_attendance === 'present' ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Present</span> : event.my_attendance === 'absent' ? <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">Absent</span> : null}
      </div>
      <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">{event.title}</h3>
      <a href={whatsappLink(settings?.admin_whatsapp || '', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with event: ${event.title}`)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:text-emerald-300"><WhatsAppIcon /> Ask about this on WhatsApp</a>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400"><MapPin className="h-4 w-4" />{event.location ? `${event.location} · ` : ''}{formatDateTime(event.starts_at)}</p>
      {event.message ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300 break-anywhere">{event.message}</p> : null}
      </div>
    </Card>
  );
}
