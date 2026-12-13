import { useOutletContext } from 'react-router-dom';
import { Button, Card, Skeleton } from '../../components/ui';
import { EventFeedCard } from '../../components/trainee/EventsSection';
import type { TraineeOutletContext } from '../TraineeDashboard';

export default function EventsPage() {
  const { data, loading, error, load } = useOutletContext<TraineeOutletContext>();
  if (loading) return <Skeleton className="h-64" />;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load events</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;
  if (!data) return null;
  const events = [...data.events].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return <section className="space-y-4" aria-label="Events"><h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Events</h1>{events.map((event) => <EventFeedCard key={event.id} event={event} />)}{events.length === 0 ? <Card className="p-8 text-center"><p className="font-bold text-slate-800 dark:text-slate-100">No events yet</p></Card> : null}</section>;
}
