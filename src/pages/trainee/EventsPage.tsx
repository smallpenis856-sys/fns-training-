import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { Button, Card, Skeleton } from '../../components/ui';
import { EventFeedCard } from '../../components/trainee/EventsSection';
import type { TraineeOutletContext } from '../TraineeDashboard';

type NavigationState = { targetType?: string; targetId?: number; filter?: 'upcoming' | 'past'; openFeedback?: boolean };

export default function EventsPage() {
  const { data, loading, error, load, now } = useOutletContext<TraineeOutletContext>();
  const [filter, setFilter] = useState<'upcoming' | 'past'>('upcoming');
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const [feedbackTargetId, setFeedbackTargetId] = useState<number | null>(null);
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

  const events = data ? data.events.filter((event) => event.type === 'professional_visit' && (filter === 'upcoming' ? new Date(event.starts_at).getTime() >= now : new Date(event.starts_at).getTime() < now))
    .sort((a, b) => filter === 'upcoming' ? new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime() : new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime()) : [];

  useEffect(() => {
    const targetId = navState.targetType === 'event' ? Number(navState.targetId) : queryTargetType === 'event' ? queryTargetId : null;
    if (!data || !targetId || handledTarget.current === targetId || !events.some((event) => event.id === targetId)) return;
    handledTarget.current = targetId;
    setHighlightedId(targetId);
    if (navState.openFeedback) setFeedbackTargetId(targetId);
    window.setTimeout(() => document.getElementById(`event-${targetId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    window.setTimeout(() => setHighlightedId(null), 3500);
    navigate(location.pathname, { replace: true, state: null });
  }, [data, events, location.pathname, location.search, navigate, navState.targetId, navState.targetType, navState.openFeedback, queryTargetId, queryTargetType]);

  if (loading) return <Skeleton className="h-64" />;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load events</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;
  if (!data) return null;

  return <section className="space-y-4" aria-label="Events">
    <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Events</h1>
    <div className="inline-flex rounded-full bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filter events by date">
      {(['upcoming', 'past'] as const).map((value) => <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize transition ${filter === value ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>{value}</button>)}
    </div>
    {events.map((event) => <EventFeedCard key={event.id} event={event} highlighted={highlightedId === event.id} pendingFeedback={(data.pending_feedback_events || []).some((item) => item.id === event.id)} openFeedback={feedbackTargetId === event.id} />)}
    {events.length === 0 ? <Card className="p-8 text-center"><p className="font-bold text-slate-800 dark:text-slate-100">No {filter} events</p></Card> : null}
  </section>;
}
