import { CalendarDays, MapPin } from 'lucide-react';
import type { EventItem } from '../../lib/types';
import { eventTypeEmoji, eventTypeLabel, formatDateTime, whatsappLink } from '../../lib/format';
import { useAuth } from '../../contexts/AuthContext';
import { WhatsAppIcon } from '../WhatsAppIcon';
import { Card, EmptyState } from '../ui';

export function EventsSection({ events, now }: { events: EventItem[]; now: number }) {
  const { profile, settings } = useAuth();
  const upcoming = events
    .filter((event) => new Date(event.starts_at).getTime() >= now - 12 * 3600000)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-2">
        <CalendarDays className="h-5 w-5 text-teal-600" />
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
          Upcoming events
        </h2>
      </div>
      {upcoming.length === 0 ? (
        <EmptyState
          title="No upcoming events"
          description="Your Admin Officer will post sessions, talks and visits here."
        />
      ) : (
        <ul className="space-y-3">
          {upcoming.map((event) => (
            <li
              key={event.id}
              className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg" aria-hidden="true">
                  {eventTypeEmoji(event.type)}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {eventTypeLabel(event.type)}
                </span>
                {event.my_attendance === 'present' ? (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                    Present
                  </span>
                ) : event.my_attendance === 'absent' ? (
                  <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">
                    Absent
                  </span>
                ) : null}
              </div>
              <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">
                {event.title}
              </h3>
              <a href={whatsappLink(settings?.admin_whatsapp || '', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with event: ${event.title}`)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:text-emerald-300"><WhatsAppIcon /> Ask about this on WhatsApp</a>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                <MapPin className="h-4 w-4" />
                {formatDateTime(event.starts_at)}
              </p>
              {event.message ? (
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300 break-anywhere">
                  {event.message}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
