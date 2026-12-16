import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { Button, Card, Skeleton } from '../../components/ui';
import { EventFeedCard } from '../../components/trainee/EventsSection';
import { isPastEvent } from '../../lib/taskStatus';
import type { TraineeOutletContext } from '../TraineeDashboard';

type NavigationState = { targetType?: string; targetId?: number; filter?: 'upcoming' | 'past' };
const SESSION_TYPES = ['learning_session', 'public_speaking_talk', 'workshop_other'];

export default function SessionsPage() {
  const { data, loading, error, load, now } = useOutletContext<TraineeOutletContext>();
  const [filter, setFilter] = useState<'upcoming' | 'past'>('upcoming');
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const handledTarget = useRef<number | null>(null);
  const navState = (location.state || {}) as NavigationState;
  const queryParams = new URLSearchParams(location.search);
  const queryTargetId = Number(queryParams.get('targetId'));
  const queryTargetType = queryParams.get('targetType');
  const queryFilter = queryParams.get('filter');

  useEffect(() => {
    const nextFilter = navState.filter || (queryFilter === 'past' || queryFilter === 'upcoming' ? queryFilter : null);
    if (nextFilter) setFilter(nextFilter);
  }, [navState.filter, queryFilter]);
  const sessions = data ? data.events.filter((event) => SESSION_TYPES.includes(event.type) && (filter === 'upcoming' ? !isPastEvent(event, now) : isPastEvent(event, now)))
    .sort((a, b) => filter === 'upcoming' ? new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime() : new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime()) : [];

  useEffect(() => {
    const targetId = navState.targetType === 'event' ? Number(navState.targetId) : queryTargetType === 'event' ? queryTargetId : null;
    if (!data || !targetId || handledTarget.current === targetId || !sessions.some((session) => session.id === targetId)) return;
    handledTarget.current = targetId;
    setHighlightedId(targetId);
    window.setTimeout(() => document.getElementById(`event-${targetId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    window.setTimeout(() => setHighlightedId(null), 3500);
    navigate(location.pathname, { replace: true, state: null });
  }, [data, location.pathname, location.search, navigate, navState.targetId, navState.targetType, queryTargetId, queryTargetType, sessions]);

  if (loading) return <Skeleton className="h-64" />;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load sessions</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;
  if (!data) return null;
  return <section className="space-y-4" aria-label="Sessions">
    <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Sessions</h1>
    <div className="inline-flex rounded-full bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filter sessions by date">
      {(['upcoming', 'past'] as const).map((value) => <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize transition ${filter === value ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-700 dark:text-teal-200' : 'text-slate-600 dark:text-slate-300'}`}>{value}</button>)}
    </div>
    {sessions.map((session) => <EventFeedCard key={session.id} event={session} now={now} highlighted={highlightedId === session.id} />)}
    {sessions.length === 0 ? <Card className="p-8 text-center"><p className="font-bold text-slate-800 dark:text-slate-100">No {filter} sessions</p></Card> : null}
  </section>;
}
