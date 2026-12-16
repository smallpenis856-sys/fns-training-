import { Crown, Gift, Trophy } from 'lucide-react';
import type { LeaderboardRow } from '../lib/types';

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

function EnrollmentLabel({ status }: { status?: LeaderboardRow['enrollment_status'] }) {
  if (!status || status === 'active') return null;
  return <span className="ml-1 text-xs font-normal text-gray-400">{status === 'left' ? 'Left' : 'Removed'}</span>;
}

export function LeaderboardDisplay({ rows }: { rows: LeaderboardRow[] }) {
  const topThree = rows.slice(0, 3);
  const remaining = rows.slice(3);
  const score = (row: LeaderboardRow) => row.leaderboard_points ?? row.points;
  const maxPoints = Math.max(1, ...rows.map((row) => Math.max(0, score(row))));

  return (
    <section className="overflow-hidden rounded-3xl bg-white text-slate-900 shadow-lg ring-1 ring-slate-200 dark:bg-[#171821] dark:text-slate-100 dark:ring-white/5">
      <div className="p-4 sm:p-6">
        <header className="mb-5 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-extrabold sm:text-xl">Leaderboard</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Team standings · ranked by points</p>
          </div>
        </header>

        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs font-medium text-amber-950 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">
          <Gift className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <p><span className="font-bold">Top Performer Reward:</span> The best performer will receive a special gift from the company!</p>
        </div>
        <p className="-mt-3 mb-5 px-1 text-[11px] text-slate-500 opacity-80 dark:text-slate-400">Ranked fairly on Tasks, Sessions &amp; Speaking Topics only — in-person Event attendance is tracked separately.</p>

        {rows.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-10 text-center dark:border-white/10 dark:bg-white/[0.03]">
            <Trophy className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
            <p className="mt-3 font-semibold text-slate-700 dark:text-slate-200">No points yet</p>
          </div>
        ) : (
          <>
            <ol aria-label="Top three trainees" className="flex items-end justify-center gap-2 sm:gap-5">
              {topThree.map((row) => {
                const first = row.rank === 1;
                const second = row.rank === 2;
                return (
                  <li
                    key={`${row.rank}-${row.full_name}`}
                    className={`flex min-w-0 flex-1 flex-col items-center ${
                      first ? 'order-2' : second ? 'order-1' : 'order-3'
                    } ${row.enrollment_status && row.enrollment_status !== 'active' ? 'opacity-75' : ''}`}
                  >
                    <div className="mb-2 flex h-5 items-center justify-center">
                      {first ? <Crown className="h-5 w-5 text-amber-300" aria-label="First place" /> : null}
                    </div>
                    <div
                      className={`flex h-12 w-12 items-center justify-center rounded-full border-2 bg-[#f1d5ac] text-sm font-extrabold text-[#392b20] shadow-md sm:h-14 sm:w-14 ${
                        first ? 'border-amber-300' : second ? 'border-slate-300' : 'border-orange-300'
                      }`}
                      aria-hidden="true"
                    >
                      {initials(row.full_name)}
                    </div>
                    <p className={`mt-2 w-full truncate text-center text-xs sm:text-sm ${row.enrollment_status && row.enrollment_status !== 'active' ? 'font-medium text-gray-400' : 'font-semibold text-slate-900 dark:text-slate-100'}`}>
                      {row.full_name}<EnrollmentLabel status={row.enrollment_status} />
                    </p>
                    <p className={`mb-2 text-[11px] ${row.enrollment_status && row.enrollment_status !== 'active' ? 'text-gray-400' : 'text-slate-500 dark:text-slate-400'}`}>{score(row)} points</p>
                    <div
                      className={`flex w-full max-w-32 items-start justify-center rounded-t-2xl border-t border-slate-200 bg-gradient-to-b from-slate-100 via-slate-200 to-slate-300 pt-4 text-3xl font-extrabold shadow-inner dark:border-white/20 dark:from-slate-500/90 dark:via-slate-800 dark:to-[#11121a] ${row.enrollment_status && row.enrollment_status !== 'active' ? 'text-gray-400' : 'text-slate-700 dark:text-white/80'} ${
                        first ? 'h-32' : second ? 'h-24' : 'h-20'
                      }`}
                    >
                      {row.rank}
                    </div>
                  </li>
                );
              })}
            </ol>

            {remaining.length > 0 ? (
              <ol start={4} aria-label="Remaining leaderboard ranks" className="mt-5 space-y-2">
                {remaining.map((row) => {
                  const percent = Math.min(100, Math.round((Math.max(0, score(row)) / maxPoints) * 100));
                  return (
                    <li
                      key={`${row.rank}-${row.full_name}`}
                      className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 sm:px-4 ${
                        row.is_me
                          ? 'border-teal-200 bg-teal-50 dark:border-teal-400/40 dark:bg-teal-400/10'
                          : 'border-slate-200 bg-slate-50 dark:border-white/[0.06] dark:bg-white/[0.035]'
                      } ${row.enrollment_status && row.enrollment_status !== 'active' ? 'opacity-75' : ''}`}
                    >
                      <span className={`w-5 shrink-0 text-center text-xs font-bold ${row.enrollment_status && row.enrollment_status !== 'active' ? 'text-gray-400' : 'text-slate-500 dark:text-slate-400'}`}>
                        {row.rank}
                      </span>
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f1d5ac] text-xs font-extrabold text-[#392b20]"
                        aria-hidden="true"
                      >
                        {initials(row.full_name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-sm ${row.enrollment_status && row.enrollment_status !== 'active' ? 'font-medium text-gray-400' : 'font-semibold text-slate-900 dark:text-slate-100'}`}>
                          {row.full_name}<EnrollmentLabel status={row.enrollment_status} />{row.is_me ? <span className="ml-1 text-teal-700 dark:text-teal-300">(you)</span> : null}
                        </p>
                        <p className={`text-xs ${row.enrollment_status && row.enrollment_status !== 'active' ? 'text-gray-400' : 'text-slate-500 dark:text-slate-400'}`}>{score(row)} points</p>
                      </div>
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full p-[3px]"
                        style={{ background: `conic-gradient(#4eaa6e ${percent}%, rgba(148,163,184,.45) 0)` }}
                        role="img"
                        aria-label={`${percent}% of the top score`}
                      >
                        <span className={`flex h-full w-full items-center justify-center rounded-full bg-white text-[11px] font-bold dark:bg-[#171821] ${row.enrollment_status && row.enrollment_status !== 'active' ? 'text-gray-400' : 'text-slate-800 dark:text-slate-200'}`}>
                          {percent}%
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
