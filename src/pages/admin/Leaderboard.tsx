import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { apiGet } from '../../lib/api';
import type { LeaderboardRow } from '../../lib/types';
import { Card, EmptyState, PageHeader, Skeleton } from '../../components/ui';

export default function Leaderboard() {
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiGet<{ leaderboard: LeaderboardRow[] }>('/api/reports?type=summary')
      .then((data) => setRows(data.leaderboard || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  const chartRows = rows.slice(0, 10);
  const maxPoints = Math.max(1, ...chartRows.map((row) => Math.max(0, row.points)));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leaderboard"
        subtitle="Trainees are ranked by total points. Only names, rank and points are shown."
      />

      {loading ? (
        <Skeleton className="h-80" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={<Trophy className="h-7 w-7" />} title="No points yet" />
        </Card>
      ) : (
        <Card className="p-4 sm:p-6">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section className="min-w-0" aria-labelledby="leaderboard-chart-title">
              <div className="mb-4">
                <h2 id="leaderboard-chart-title" className="font-extrabold text-slate-900 dark:text-slate-50">
                  Top {chartRows.length} trainees
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Points earned · ranked highest to lowest
                </p>
              </div>

              <div className="overflow-x-auto pb-1" aria-hidden="true">
                <div className="min-w-[560px]">
                  <div className="relative h-56">
                    <div className="absolute inset-0 flex flex-col justify-between">
                      {[0, 1, 2, 3].map((line) => (
                        <div key={line} className="border-t border-dashed border-slate-200 dark:border-slate-700" />
                      ))}
                    </div>
                    <div className="absolute inset-0 flex items-end gap-3 px-2">
                      {chartRows.map((row, index) => {
                        const height = Math.max((Math.max(0, row.points) / maxPoints) * 78, 4);
                        return (
                          <div
                            key={`${row.rank}-${row.full_name}`}
                            className="relative z-10 flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                          >
                            <span className="mb-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                              {row.points}
                            </span>
                            <div
                              className={`w-full max-w-12 rounded-t-md transition-colors ${
                                index === 0 ? 'bg-teal-600' : 'bg-teal-400'
                              }`}
                              style={{ height: `${height}%` }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mt-2 flex gap-3 px-2">
                    {chartRows.map((row) => (
                      <span
                        key={`${row.rank}-${row.full_name}-label`}
                        title={row.full_name}
                        className="min-w-0 flex-1 truncate text-center text-[11px] font-medium text-slate-600 dark:text-slate-300"
                      >
                        {row.full_name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section
              className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-950/30"
              aria-label="Full leaderboard ranking"
            >
              <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_3.5rem] gap-2 border-b border-slate-200 px-3 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <span>Rank</span>
                <span>Trainee</span>
                <span className="text-right">Points</span>
              </div>
              <ol className="max-h-80 divide-y divide-slate-200 overflow-y-auto dark:divide-slate-800">
                {rows.map((row) => (
                  <li
                    key={`${row.rank}-${row.full_name}`}
                    className="grid grid-cols-[2.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 px-3 py-2.5"
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-extrabold ${
                        row.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : row.rank === 2
                          ? 'bg-slate-300 text-slate-900'
                          : row.rank === 3
                          ? 'bg-amber-700 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {row.rank}
                    </span>
                    <span className="truncate text-sm font-medium text-slate-700 dark:text-slate-200">
                      {row.full_name}
                    </span>
                    <span className="text-right text-sm font-bold text-teal-700 dark:text-teal-300">
                      {row.points}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </Card>
      )}
    </div>
  );
}
