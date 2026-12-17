import { Card } from '../ui';
import type { ProgressSummary } from '../../lib/types';

export function ProgressSection({ progress }: { progress: ProgressSummary }) {
  const scores = [
    { label: 'Tasks', value: progress.task_points, maximum: 60 },
    { label: 'Sessions', value: progress.session_points, maximum: 30 },
    { label: 'Total', value: progress.total_points, maximum: 90 },
  ];
  return <Card className="p-4 sm:p-5">
    <h2 className="mb-4 text-lg font-extrabold text-slate-900 dark:text-slate-50">Your progress</h2>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{scores.map(({ label, value, maximum }) => <div key={label} className="rounded-2xl border border-slate-200 p-4 text-center dark:border-slate-800"><p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label} /{maximum}</p><p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-slate-50">{value} / {maximum}</p></div>)}</div>
  </Card>;
}
