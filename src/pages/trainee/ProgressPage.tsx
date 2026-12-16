import { useOutletContext } from 'react-router-dom';
import { Card, Skeleton } from '../../components/ui';
import { ProgressSection } from '../../components/trainee/ProgressSection';
import { LeaderboardSection } from '../../components/trainee/LeaderboardSection';
import type { TraineeOutletContext } from '../TraineeDashboard';

export default function ProgressPage() {
  const { data, loading } = useOutletContext<TraineeOutletContext>();
  if (loading) return <div className="space-y-4"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  if (!data) return <Card className="p-6">Progress is unavailable.</Card>;
  return <section className="space-y-6 pt-1" aria-label="Progress and leaderboard"><h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Progress &amp; Leaderboard</h1><ProgressSection progress={data.progress} tasks={data.tasks} events={data.events} /><LeaderboardSection rows={data.leaderboard} /></section>;
}
