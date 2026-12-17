import { Crown, Gift, Trophy } from 'lucide-react';
import type { LeaderboardRow } from '../lib/types';

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
}

function EnrollmentLabel({ status }: { status?: LeaderboardRow['enrollment_status'] }) {
  if (!status || status === 'active') return null;
  return <span className="ml-1 text-xs font-normal text-slate-400">· {status === 'left' ? 'Left' : 'Removed'}</span>;
}

export function LeaderboardDisplay({ rows }: { rows: LeaderboardRow[] }) {
  const activeRows = rows.filter((row) => row.enrollment_status === 'active');
  const inactiveRows = rows.filter((row) => row.enrollment_status !== 'active');
  const topThree = activeRows.slice(0, 3).map((row, index) => ({ ...row, rank: index + 1 }));
  const remaining = [
    ...activeRows.slice(3).map((row, index) => ({ row, rank: index + 4 })),
    ...inactiveRows.map((row) => ({ row, rank: null as number | null })),
  ];
  const currentRank = activeRows.findIndex((row) => row.is_me) + 1;
  const currentRow = rows.find((row) => row.is_me);
  const isCurrentWinner = currentRank === 1 && (currentRow?.points ?? 0) > 0;
  const maxPoints = Math.max(1, ...activeRows.map((row) => Math.max(0, row.points)));

  return (
    <section className="overflow-hidden rounded-3xl bg-white text-slate-900 shadow-lg ring-1 ring-slate-200 dark:bg-[#171821] dark:text-slate-100 dark:ring-white/5">
      <div className="p-4 sm:p-6">
        <header className="mb-5 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-[#146C38] dark:bg-emerald-400/15 dark:text-emerald-300">
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-extrabold sm:text-xl">Leaderboard</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Active team standings · ranked by points</p>
          </div>
        </header>

        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs font-medium text-amber-950 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">
          <Gift className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <p>{isCurrentWinner
            ? <>Congratulations, <strong>{currentRow?.full_name?.split(/\s+/)[0]}</strong>! You’re leading the active leaderboard. Keep it up—the First Noble Step gift is waiting for our top performer.</>
            : <><span className="font-bold">Top Performer Reward:</span> The active trainee in first place will receive a special gift from First Noble Step.</>}
          </p>
        </div>

        {activeRows.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-10 text-center dark:border-white/10 dark:bg-white/[0.03]">
            <Trophy className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
            <p className="mt-3 font-semibold text-slate-700 dark:text-slate-200">No active trainee points yet</p>
          </div>
        ) : (
          <>
            <ol aria-label="Top three active trainees" className="flex items-end justify-center gap-2 sm:gap-5">
              {topThree.map((row) => {
                const first = row.rank === 1;
                const second = row.rank === 2;
                return <li key={row.trainee_id || `${row.rank}-${row.full_name}`} className={`flex min-w-0 flex-1 flex-col items-center ${first ? 'order-2' : second ? 'order-1' : 'order-3'}`}>
                  <div className="mb-2 flex h-5 items-center justify-center">
                    {first ? <Crown className="h-5 w-5 text-amber-400" aria-label="First place" /> : null}
                  </div>
                  <div className={`flex h-12 w-12 items-center justify-center rounded-full border-2 text-sm font-extrabold shadow-md sm:h-14 sm:w-14 ${first ? 'border-amber-300 bg-amber-100 text-amber-950' : second ? 'border-slate-300 bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-white' : 'border-orange-300 bg-orange-100 text-orange-950'}`} aria-hidden="true">{initials(row.full_name)}</div>
                  <p className="mt-2 w-full truncate text-center text-xs font-semibold sm:text-sm">{row.full_name}{row.is_me ? <span className="ml-1 text-[#146C38] dark:text-emerald-300">(you)</span> : null}</p>
                  <p className="mb-2 text-[11px] text-slate-500 dark:text-slate-400">{row.points} points</p>
                  <div className={`flex w-full max-w-32 items-start justify-center rounded-t-2xl border-t pt-4 text-3xl font-extrabold shadow-inner ${first ? 'h-32 border-amber-300 bg-gradient-to-b from-amber-100 to-amber-300 text-amber-950' : second ? 'h-24 border-slate-300 bg-gradient-to-b from-slate-100 to-slate-300 text-slate-700 dark:from-slate-500 dark:to-slate-800 dark:text-white' : 'h-20 border-orange-300 bg-gradient-to-b from-orange-100 to-orange-300 text-orange-950'}`}>{row.rank}</div>
                </li>;
              })}
            </ol>

            {remaining.length > 0 ? <ol aria-label="Other leaderboard trainees" className="mt-5 space-y-2">
              {remaining.map(({ row, rank }) => {
                const percent = Math.min(100, Math.round((Math.max(0, row.points) / maxPoints) * 100));
                return <li key={row.trainee_id || `${row.rank}-${row.full_name}`} className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 sm:px-4 ${row.is_me ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-400/40 dark:bg-emerald-400/10' : 'border-slate-200 bg-slate-50 dark:border-white/[0.06] dark:bg-white/[0.035]'}`}>
                  <span className="w-5 shrink-0 text-center text-xs font-bold text-slate-500 dark:text-slate-400">{rank ?? '—'}</span>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-extrabold text-[#0C4624] dark:bg-emerald-900 dark:text-emerald-100" aria-hidden="true">{initials(row.full_name)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{row.full_name}<EnrollmentLabel status={row.enrollment_status} />{row.is_me ? <span className="ml-1 text-[#146C38] dark:text-emerald-300">(you)</span> : null}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{row.points} points</p>
                  </div>
                  {row.enrollment_status === 'active' ? <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full p-[3px]" style={{ background: `conic-gradient(#4eaa6e ${percent}%, rgba(148,163,184,.45) 0)` }} role="img" aria-label={`${percent}% of the active top score`}><span className="flex h-full w-full items-center justify-center rounded-full bg-white text-[11px] font-bold text-slate-800 dark:bg-[#171821] dark:text-slate-200">{percent}%</span></div> : <span className="shrink-0 text-xs text-slate-400">Inactive</span>}
                </li>;
              })}
            </ol> : null}
          </>
        )}
      </div>
    </section>
  );
}
