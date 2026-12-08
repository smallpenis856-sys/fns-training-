import { Award, CheckCircle2, Clock, Trophy } from 'lucide-react';
import type { ProgressSummary } from '../../lib/types';
import { Card } from '../ui';

export function ProgressSection({ progress }: { progress: ProgressSummary }) {
  const items = [
    {
      label: 'Approved tasks',
      value: progress.approved_tasks,
      icon: <CheckCircle2 className="h-5 w-5" />,
    },
    { label: 'Late submissions', value: progress.late_count, icon: <Clock className="h-5 w-5" /> },
    { label: 'Total points', value: progress.total_points, icon: <Trophy className="h-5 w-5" /> },
  ];

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-2">
        <Award className="h-5 w-5 text-teal-600" />
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">Your progress</h2>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {items.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl bg-slate-50 p-3 text-center dark:bg-slate-800/60"
          >
            <div className="mx-auto mb-1 flex h-9 w-9 items-center justify-center rounded-xl bg-white text-teal-600 shadow-xs dark:bg-slate-900">
              {item.icon}
            </div>
            <p className="text-xl font-extrabold text-slate-900 dark:text-slate-50">{item.value}</p>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {item.label}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {(['A', 'B', 'C'] as const).map((grade) => (
          <div
            key={grade}
            className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-800"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-sm font-extrabold text-white">
              {grade}
            </span>
            <div>
              <p className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
                {progress.grade_counts[grade]}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Grade {grade}</p>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Points: grade A = 3, B = 2, C = 1. Submit early for a bonus (+1, or +2 if you submit two
        days before the deadline). Late work loses 1 point. Each event you attend gives +1.
      </p>
    </Card>
  );
}
