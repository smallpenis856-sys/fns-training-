import { Trophy } from 'lucide-react';
import type { LeaderboardRow } from '../../lib/types';
import { Card, EmptyState } from '../ui';

export function LeaderboardSection({ rows }: { rows: LeaderboardRow[] }) {
  const me = rows.find((row) => row.is_me);
  const top = rows.slice(0, 10);

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-2">
        <Trophy className="h-5 w-5 text-amber-500" />
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">Leaderboard</h2>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No points yet" description="Points appear as soon as work is approved." />
      ) : (
        <>
          {me ? (
            <div className="mb-4 flex items-center gap-3 rounded-2xl bg-teal-50 p-3 dark:bg-teal-950/50">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-sm font-extrabold text-white">
                #{me.rank}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                  {me.full_name} (you)
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">{me.points} points</p>
              </div>
            </div>
          ) : null}

          <ol className="divide-y divide-slate-100 dark:divide-slate-800">
            {top.map((row) => (
              <li
                key={`${row.rank}-${row.full_name}`}
                className={`flex items-center gap-3 py-2.5 ${
                  row.is_me ? 'font-bold text-teal-700 dark:text-teal-300' : ''
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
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
                <span className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-100">
                  {row.full_name}
                </span>
                <span className="shrink-0 text-sm font-bold text-slate-700 dark:text-slate-200">
                  {row.points}
                </span>
              </li>
            ))}
          </ol>
          {rows.length > top.length ? (
            <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
              Showing the top {top.length} of {rows.length} trainees
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}
