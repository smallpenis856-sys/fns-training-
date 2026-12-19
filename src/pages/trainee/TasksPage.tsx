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
  const attentionTasks = data?.tasks.filter((task) => taskStatus(task) === 'pending' || taskStatus(task) === 'rejected').sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) || [];
  const historyTasks = data?.tasks.filter((task) => taskStatus(task) === 'approved' || taskStatus(task) === 'submitted') || [];
  const pinnedAnnouncements = data?.events.filter((event) => event.type === 'announcement' && event.is_pinned) || [];
  useEffect(() => {
    const targetType = navState.targetType === 'task' || navState.targetType === 'event' ? navState.targetType : null;
    const targetId = targetType ? Number(navState.targetId) : null;
    if (!data || !targetType || !targetId || handledTarget.current === targetId) return;
    const exists = targetType === 'task'
      ? data.tasks.some((task) => task.id === targetId)
      : data.events.some((event) => event.id === targetId && event.type === 'announcement' && event.is_pinned);
    if (!exists) return;
    handledTarget.current = targetId;
    setHighlightedId(targetId);
    const elementId = targetType === 'task' ? `task-${targetId}` : `event-${targetId}`;
    window.setTimeout(() => document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    window.setTimeout(() => setHighlightedId(null), 3500);
    navigate(location.pathname, { replace: true, state: null });
  }, [data, location.pathname, navigate, navState.targetId, navState.targetType]);

  if (loading) return <div className="space-y-4"><Skeleton className="h-56 w-full" /><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /></div>;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load your dashboard</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;
  if (!data) return null;
  return (
    <>
      <InstallPrompt />
      <section className="space-y-2.5" aria-label="Tasks">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Tasks</h1>

        {pinnedAnnouncements.length > 0 ? (
          <section className="space-y-2.5 pt-2" aria-label="Pinned announcements">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">Pinned Announcements</h2>
            {pinnedAnnouncements.map((event) => <EventFeedCard key={`event-${event.id}`} event={event} highlighted={highlightedId === event.id} />)}
          </section>
        ) : null}

        {attentionTasks.map((task) => (
          <TaskCard key={`task-${task.id}`} task={task} now={now} variant="attention" onChanged={load} highlighted={highlightedId === task.id} />
        ))}
        {attentionTasks.length === 0 && historyTasks.length === 0 ? <Card className="p-8 text-center"><p className="font-bold text-slate-800 dark:text-slate-100">No tasks yet</p></Card> : null}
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
