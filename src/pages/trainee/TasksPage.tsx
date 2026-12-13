import { useOutletContext } from 'react-router-dom';
import { Card, Button, Skeleton } from '../../components/ui';
import { InstallPrompt } from '../../components/InstallPrompt';
import { TaskCard } from '../../components/trainee/TaskCard';
import { EventFeedCard } from '../../components/trainee/EventsSection';
import { taskStatus } from '../../lib/taskStatus';
import type { TraineeOutletContext } from '../TraineeDashboard';

export default function TasksPage() {
  const { data, loading, error, load, now } = useOutletContext<TraineeOutletContext>();
  if (loading) return <div className="space-y-4"><Skeleton className="h-56 w-full" /><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /></div>;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load your dashboard</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;
  if (!data) return null;
  const feed = [...data.tasks.map((item) => ({ kind: 'task' as const, created: item.created_at, item })), ...data.events.map((item) => ({ kind: 'event' as const, created: item.created_at, item }))].sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime());
  return <><InstallPrompt /><section className="space-y-4" aria-label="Tasks and latest updates"><h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Tasks</h1>{feed.map((entry) => entry.kind === 'task' ? <TaskCard key={`task-${entry.item.id}`} task={entry.item} now={now} variant={taskStatus(entry.item) === 'pending' || taskStatus(entry.item) === 'rejected' ? 'attention' : 'history'} onChanged={load} /> : <EventFeedCard key={`event-${entry.item.id}`} event={entry.item} />)}{feed.length === 0 ? <Card className="p-8 text-center"><p className="font-bold text-slate-800 dark:text-slate-100">No updates yet</p></Card> : null}</section></>;
}
