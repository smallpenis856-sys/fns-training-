import { useOutletContext } from 'react-router-dom';
import { Card, Skeleton } from '../../components/ui';
import { LeaderboardSection } from '../../components/trainee/LeaderboardSection';
import type { TraineeOutletContext } from '../TraineeDashboard';

export default function ProgressPage() {
  const { data, loading } = useOutletContext<TraineeOutletContext>();
  if (loading) return <Skeleton className="h-64" />;
  if (!data) return <Card className="p-6">Leaderboard is unavailable.</Card>;
  return <section className="space-y-6 pt-1" aria-label="Leaderboard"><h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Leaderboard</h1><LeaderboardSection rows={data.leaderboard} /></section>;
}
