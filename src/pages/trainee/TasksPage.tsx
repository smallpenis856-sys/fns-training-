import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { Card, Button, Skeleton } from '../../components/ui';
import { InstallPrompt } from '../../components/InstallPrompt';
import { TaskCard } from '../../components/trainee/TaskCard';
import { EventFeedCard } from '../../components/trainee/EventsSection';
import { taskStatus } from '../../lib/taskStatus';
import type { TraineeOutletContext } from '../TraineeDashboard';

export default function TasksPage() {
  const { data, loading, error, load, now } = useOutletContext<TraineeOutletContext>();
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const handledTarget = useRef<number | null>(null);
  const navState = (location.state || {}) as { targetType?: string; targetId?: number };
  const historyTasks = data?.tasks.filter((task) => taskStatus(task) === 'approved' || taskStatus(task) === 'submitted') || [];
  const feed = data ? [
    ...data.tasks.filter((item) => taskStatus(item) === 'pending' || taskStatus(item) === 'rejected')
      .map((item) => ({ kind: 'task' as const, pinned: false, created: item.created_at, item })),
    ...data.events.filter((item) => item.type === 'announcement')
      .map((item) => ({ kind: 'event' as const, pinned: Boolean(item.is_pinned), created: item.created_at, item })),
  ].sort((a, b) => Number(b.pinned) - Number(a.pinned) || new Date(b.created).getTime() - new Date(a.created).getTime()) : [];

  useEffect(() => {
    const targetId = navState.targetType === 'task' ? Number(navState.targetId) : null;
    if (!data || !targetId || handledTarget.current === targetId || !data.tasks.some((task) => task.id === targetId)) return;
    handledTarget.current = targetId;
    setHighlightedId(targetId);
    window.setTimeout(() => document.getElementById(`task-${targetId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    window.setTimeout(() => setHighlightedId(null), 3500);
    navigate(location.pathname, { replace: true, state: null });
  }, [data, location.pathname, navigate, navState.targetId, navState.targetType]);

  if (loading) return <div className="space-y-4"><Skeleton className="h-56 w-full" /><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /></div>;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load your dashboard</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;
  if (!data) return null;
  return (
    <>
      <InstallPrompt />
      <section className="space-y-2.5" aria-label="Tasks and latest updates">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Tasks</h1>
        {feed.map((entry) => entry.kind === 'task' ? (
          <TaskCard key={`task-${entry.item.id}`} task={entry.item} now={now} variant="attention" onChanged={load} highlighted={highlightedId === entry.item.id} />
        ) : (
          <EventFeedCard key={`event-${entry.item.id}`} event={entry.item} now={now} />
        ))}
        {feed.length === 0 && historyTasks.length === 0 ? <Card className="p-8 text-center"><p className="font-bold text-slate-800 dark:text-slate-100">No updates yet</p></Card> : null}
      </section>
      {historyTasks.length > 0 ? (
        <section className="mt-6 space-y-2.5" aria-label="Task history">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">History</h2>
          {historyTasks.map((task) => <TaskCard key={`task-${task.id}`} task={task} now={now} variant="history" onChanged={load} highlighted={highlightedId === task.id} />)}
        </section>
      ) : null}
    </>
  );
}
