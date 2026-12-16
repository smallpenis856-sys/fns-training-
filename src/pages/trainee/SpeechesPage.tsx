import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { CalendarDays, Clock3, Mic, Video } from 'lucide-react';
import { Button, Card, Skeleton } from '../../components/ui';
import { WhatsAppIcon } from '../../components/WhatsAppIcon';
import { FormattedText } from '../../components/FormattedText';
import { useAuth } from '../../contexts/AuthContext';
import { formatEventDate, formatEventTime, whatsappLink } from '../../lib/format';
import { isPastEvent } from '../../lib/taskStatus';
import type { EventItem } from '../../lib/types';
import type { TraineeOutletContext } from '../TraineeDashboard';

type NavigationState = { targetType?: string; targetId?: number; filter?: 'upcoming' | 'past' };

function SpeakingTopicCard({ event, now, highlighted }: { event: EventItem; now: number; highlighted: boolean }) {
  const { profile, settings } = useAuth();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const past = isPastEvent(event, now);
  const meetingLink = event.meeting_link || '';
  const validMeetingLink = /^https?:\/\//i.test(meetingLink);
  const duration = event.duration || '3–5 minutes';
  const durationChip = duration.replace(/\s*minutes?\s*/i, ' mins');
  const date = event.starts_at ? formatEventDate(event.starts_at) : '';
  const time = event.starts_at ? formatEventTime(event.starts_at) : '';
  const askHref = whatsappLink(settings?.admin_whatsapp || '', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I have a question about speaking topic: ${event.title}`);

  const detailContent = (detail: boolean) => <>
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#146C38]"><Mic className="h-3.5 w-3.5" />Speaking Topic</span>
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"><Clock3 className="h-3.5 w-3.5" />{durationChip}</span>
      {date ? <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"><CalendarDays className="h-3.5 w-3.5" />{date}</span> : null}
      {time ? <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"><Clock3 className="h-3.5 w-3.5" />{time}</span> : null}
    </div>
    <h2 className={`${detail ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'} mt-3 break-words font-bold text-gray-900 dark:text-slate-50`}>{event.title}</h2>
    {event.message ? <div className="mt-3 mb-3 rounded-xl border border-[#146C38]/35 bg-[#F2F9F4] p-3.5 sm:p-4 text-sm text-gray-800 leading-relaxed whitespace-pre-line break-words dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-slate-200"><FormattedText>{event.message}</FormattedText></div> : null}
    {meetingLink ? <div className="mt-4 space-y-2">
      {past ? <button type="button" disabled aria-disabled="true" className="pointer-events-none inline-flex min-h-[44px] cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-gray-300 bg-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-500 opacity-80"><Video className="h-4 w-4" />Join Meeting</button>
        : validMeetingLink ? <a href={meetingLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#146C38] px-4 py-2.5 text-sm font-semibold text-white"><Video className="h-4 w-4" />Join Meeting</a> : null}
      {past || !validMeetingLink ? <p className="break-all text-xs text-gray-400">{meetingLink}</p> : null}
    </div> : null}
    <div className="mt-4 border-t border-gray-100 pt-3 dark:border-slate-800"><a href={askHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 sm:w-auto"><WhatsAppIcon />Ask about this on WhatsApp</a></div>
  </>;

  return <>
    <Card id={`event-${event.id}`} className={`p-5 ${highlighted ? 'ring-4 ring-teal-400 ring-offset-2' : ''}`}>
      <div className="mb-2 flex justify-end"><button type="button" onClick={() => setDetailsOpen(true)} className="text-sm font-semibold text-[#146C38] underline">View details</button></div>
      {detailContent(false)}
    </Card>
    {detailsOpen ? <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-black/60 p-4" role="presentation" onClick={() => setDetailsOpen(false)}>
      <section role="dialog" aria-modal="true" aria-label={`Speaking Topic: ${event.title}`} className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900" onClick={(click) => click.stopPropagation()}>
        <div className="mb-3 flex justify-end"><button type="button" onClick={() => setDetailsOpen(false)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Close</button></div>
        {detailContent(true)}
      </section>
    </div> : null}
  </>;
}

export default function SpeechesPage() {
  const { data, loading, error, load, now } = useOutletContext<TraineeOutletContext>();
  const [filter, setFilter] = useState<'upcoming' | 'past'>('upcoming');
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const handledTarget = useRef<number | null>(null);
  const navState = (location.state || {}) as NavigationState;
  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const queryId = Number(queryParams.get('targetId'));
  const queryFilter = queryParams.get('filter');

  useEffect(() => {
    const nextFilter = navState.filter || (queryFilter === 'past' || queryFilter === 'upcoming' ? queryFilter : null);
    if (nextFilter) setFilter(nextFilter);
  }, [navState.filter, queryFilter]);

  const topics = useMemo(() => (data?.events || []).filter((event) => event.type === 'public_speaking_talk' && event.approval_status === 'approved' && (filter === 'past' ? isPastEvent(event, now) : !isPastEvent(event, now)))
    .sort((a, b) => filter === 'upcoming' ? new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime() : new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime()), [data?.events, filter, now]);

  useEffect(() => {
    const targetId = navState.targetType === 'event' ? Number(navState.targetId) : queryParams.get('targetType') === 'event' ? queryId : null;
    if (!data || !targetId || handledTarget.current === targetId || !topics.some((topic) => topic.id === targetId)) return;
    handledTarget.current = targetId;
    setHighlightedId(targetId);
    window.setTimeout(() => document.getElementById(`event-${targetId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    window.setTimeout(() => setHighlightedId(null), 3500);
    navigate(location.pathname, { replace: true, state: null });
  }, [data, location.pathname, navigate, navState.targetId, navState.targetType, queryId, queryParams, topics]);

  if (loading) return <Skeleton className="h-64" />;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load speaking topics</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;
  if (!data) return null;
  return <section className="space-y-4" aria-label="Speaking Topics">
    <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Speaking Topics</h1>
    <div className="inline-flex rounded-full bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filter speaking topics by date">
      {(['upcoming', 'past'] as const).map((value) => <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize transition ${filter === value ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-700 dark:text-teal-200' : 'text-slate-600 dark:text-slate-300'}`}>{value}</button>)}
    </div>
    {topics.map((topic) => <SpeakingTopicCard key={topic.id} event={topic} now={now} highlighted={highlightedId === topic.id} />)}
    {topics.length === 0 ? <Card className="p-8 text-center"><p className="font-bold text-slate-800 dark:text-slate-100">{filter === 'upcoming' ? 'No upcoming speaking topics' : 'No past speaking topics'}</p></Card> : null}
  </section>;
}
