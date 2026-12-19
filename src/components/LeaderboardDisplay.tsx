import { Crown, Gift, Trophy } from 'lucide-react';
import type { LeaderboardRow } from '../lib/types';
import { leaderContext } from '../lib/leaderboard';
import type { RankedLeaderboardRow } from '../lib/leaderboard';

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

function clampPercent(value: number, max: number) {
  if (!Number.isFinite(value) || max <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / max) * 100)));
}

function EnrollmentPill({ status }: { status?: LeaderboardRow['enrollment_status'] }) {
  if (!status || status === 'active') return null;
  const left = status === 'left';
  return (
    <span className={`ml-1.5 inline-flex shrink-0 rounded-full px-2 py-0.5 align-middle text-[10px] font-bold ${left ? 'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300' : 'bg-slate-200 text-slate-500 dark:bg-white/10 dark:text-slate-400'}`}>
      {left ? 'Left' : 'Removed'}
    </span>
  );
}

const PODIUM = [
  {
    pedestal: 'min-h-[64px] border-amber-300 bg-gradient-to-b from-[#FDE047] via-[#F59E0B] to-[#D97706] text-amber-950',
    ring: 'conic-gradient(from 200deg, #F59E0B, #FDE047, #F59E0B, #B45309, #F59E0B)',
    avatar: 'bg-[#FFFBEB] text-[#92400E]',
    avatarSize: 'h-14 w-14 sm:h-16 sm:w-16',
    score: 'text-[#B45309] dark:text-amber-300',
    label: 'LEADER',
  },
  {
    pedestal: 'min-h-[48px] border-[#B5D7C2] bg-gradient-to-b from-[#DFF3E6] to-[#A9D8BC] text-[#14532D]',
    ring: 'conic-gradient(from 210deg, #146C38, #1E8A4C, #86EFAC, #146C38)',
    avatar: 'bg-[#F1F8F3] text-[#14532D] dark:bg-[#146C38]/30 dark:text-emerald-100',
    avatarSize: 'h-12 w-12 sm:h-14 sm:w-14',
    score: 'text-slate-500 dark:text-slate-400',
    label: 'RUNNER-UP',
  },
  {
    pedestal: 'min-h-[40px] border-slate-200 bg-gradient-to-b from-[#E7EFE9] to-[#CBD5D1] text-slate-700',
    ring: 'conic-gradient(from 150deg, #146C38, #86EFAC, #1E8A4C, #146C38)',
    avatar: 'bg-[#F1F8F3] text-[#14532D] dark:bg-[#146C38]/30 dark:text-emerald-100',
    avatarSize: 'h-12 w-12 sm:h-14 sm:w-14',
    score: 'text-slate-500 dark:text-slate-400',
    label: 'THIRD',
  },
] as const;

export function LeaderboardDisplay({ rows, showSpotlight = false }: { rows: LeaderboardRow[]; showSpotlight?: boolean }) {
  const { active, inactive, me, leader, tiedTop, isTopActiveLeader, gapToLeader } = leaderContext(rows);
  const podiumSlots = [active[1], active[0], active[2]].filter((row): row is RankedLeaderboardRow => Boolean(row));
  const standings = [...active.slice(3), ...inactive];
  const leaderFirstName = leader ? leader.full_name.trim().split(/\s+/)[0] || leader.full_name : '';
  const rewardSubtitle = leader && gapToLeader !== null
    ? gapToLeader > 0
      ? `${leaderFirstName} leads at ${leader.points} pts — ${gapToLeader} pts behind #1. Keep climbing!`
      : `${leaderFirstName} leads at ${leader.points} pts — Keep climbing!`
    : 'Keep submitting tasks & attending sessions to win the special gift!';

  return (
    <section className="overflow-hidden rounded-3xl bg-white text-slate-900 shadow-lg ring-1 ring-slate-200 dark:bg-[#171821] dark:text-slate-100 dark:ring-white/5">
      <div className="p-4 sm:p-6">
        <header className="mb-5 flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold sm:text-xl">Leaderboard</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Ranked out of 90 pts · Tasks (60) + Sessions (30)</p>
          </div>
        </header>

        {showSpotlight && isTopActiveLeader && me ? (
          <div className="mb-5 rounded-2xl p-4 sm:p-5" style={{ border: '1.5px solid #F59E0B', background: 'linear-gradient(120deg, #FFFBEB, #FEF3C7)' }}>
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F59E0B] text-white" aria-hidden="true">
                <Gift className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="font-extrabold text-[#78350F]">{tiedTop ? 'Top spot shared — gift aap ke haath mein hai! Keep it up!' : 'Gift to aap ka hai! Keep it up!'}</p>
                <p className="mt-1 text-sm text-[#92400E]">You hold #1 right now with {me.points}/90 pts — stay consistent!</p>
              </div>
            </div>
          </div>
        ) : showSpotlight ? (
          <div className="mb-5 rounded-2xl border border-[#B5D7C2] bg-[#F1F8F3] p-4 dark:border-[#146C38]/40 dark:bg-[#146C38]/15 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#146C38] text-white" aria-hidden="true">
                <Gift className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="font-extrabold text-[#14532D] dark:text-emerald-200">Top Performer Reward</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{rewardSubtitle}</p>
              </div>
            </div>
          </div>
        ) : null}

        {rows.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-10 text-center dark:border-white/10 dark:bg-white/[0.03]">
            <Trophy className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
            <p className="mt-3 font-semibold text-slate-700 dark:text-slate-200">No points yet</p>
          </div>
        ) : (
          <>
            {podiumSlots.length > 0 ? (
              <ol aria-label="Top three trainees" className="flex items-end justify-center gap-2 sm:gap-4">
                {podiumSlots.map((row) => {
                  const pos = active.indexOf(row);
                  const style = PODIUM[pos];
                  const isMe = Boolean(row.is_me);
                  return (
                    <li key={`${row.full_name}-${pos}`} className="flex min-w-0 max-w-[150px] flex-1 flex-col items-center">
                      <div className="mb-1.5 flex h-6 items-center justify-center">
                        {pos === 0 ? <Crown className="h-6 w-6 text-[#F59E0B]" fill="currentColor" aria-label="First place" /> : null}
                      </div>
                      <div className={`rounded-full p-[3px] shadow-md ${style.avatarSize}`} style={{ background: style.ring }} aria-hidden="true">
                        <span className={`flex h-full w-full items-center justify-center rounded-full text-sm font-extrabold ${style.avatar}`}>{initials(row.full_name)}</span>
                      </div>
                      <p className="mt-2 w-full truncate text-center text-xs font-bold sm:text-sm" title={row.full_name}>{row.full_name}</p>
                      <p className={`text-[11px] font-semibold tabular-nums ${style.score}`}>{row.points} pts</p>
                      <p className={`mt-1 text-[10px] font-extrabold tracking-[0.14em] ${isMe ? 'text-[#146C38] dark:text-emerald-300' : style.score}`}>{isMe ? 'YOU' : style.label}</p>
                      <div className={`mt-2 flex w-full items-start justify-center rounded-t-xl border pt-2 text-2xl font-extrabold shadow-inner ${style.pedestal} ${isMe ? 'border-2 border-[#146C38]' : ''}`} aria-hidden="true">
                        {pos + 1}
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : null}

            {standings.length > 0 ? (
              <ol aria-label="Standings" className="mt-5 space-y-2">
                {standings.map((row) => {
                  const ranked = row as RankedLeaderboardRow;
                  const isActive = !row.enrollment_status || row.enrollment_status === 'active';
                  const isMe = Boolean(row.is_me) && isActive;
                  const percent = clampPercent(Math.max(0, row.points || 0), 90);
                  return (
                    <li
                      key={`${row.full_name}-${row.enrollment_status || 'active'}-${row.points}`}
                      className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 sm:px-4 ${
                        !isActive
                          ? 'border-dashed border-slate-300 bg-slate-50 text-slate-500 opacity-80 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400'
                          : isMe
                            ? 'border-[#146C38] bg-[#F1F8F3] dark:border-[#1E8A4C] dark:bg-[#146C38]/20'
                            : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.03]'
                      }`}
                    >
                      <span className="w-6 shrink-0 text-center text-xs font-extrabold tabular-nums text-slate-500 dark:text-slate-400">
                        {isActive ? ranked.displayRank ?? '—' : '—'}
                      </span>
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${isActive ? 'bg-[#F1F8F3] text-[#146C38] ring-1 ring-[#B5D7C2] dark:bg-[#146C38]/25 dark:text-emerald-200' : 'bg-slate-200 text-slate-500 dark:bg-white/10 dark:text-slate-400'}`}
                        aria-hidden="true"
                      >
                        {initials(row.full_name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {row.full_name}
                          {!isActive ? <EnrollmentPill status={row.enrollment_status} /> : null}
                          {isMe ? <span className="ml-1.5 inline-flex shrink-0 rounded-full bg-[#146C38] px-2 py-0.5 align-middle text-[10px] font-bold text-white">You</span> : null}
                        </p>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10" role="img" aria-label={`${percent}% of 90 points`}>
                          <div className={`h-full rounded-full ${isActive ? 'bg-[#1E8A4C]' : 'bg-slate-300 dark:bg-slate-500'}`} style={{ width: `${percent}%` }} />
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-extrabold tabular-nums">
                        {row.points} <span className="text-[11px] font-semibold text-slate-400">/90</span>
                      </span>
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
