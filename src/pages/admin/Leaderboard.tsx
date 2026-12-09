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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leaderboard"
        subtitle="Trainees are ranked by total points. Only names, rank and points are shown."
      />

      {loading ? (
        <Skeleton className="h-64" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={<Trophy className="h-7 w-7" />} title="No points yet" />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Trainee</th>
                  <th className="px-4 py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((row) => (
                  <tr key={`${row.rank}-${row.full_name}`}>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-extrabold ${
                          row.rank === 1
                            ? 'bg-amber-400 text-slate-950'
                            : row.rank === 2
                            ? 'bg-slate-300 text-slate-900'
                            : row.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {row.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold">{row.full_name}</td>
                    <td className="px-4 py-3 text-right font-bold text-teal-700 dark:text-teal-300">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
