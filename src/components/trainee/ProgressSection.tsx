import type { LeaderboardRow, ProgressSummary } from '../../lib/types';
import { leaderContext } from '../../lib/leaderboard';

function clampPercent(value: number, max: number) {
  if (!Number.isFinite(value) || max <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / max) * 100)));
}

export function ProgressSection({ progress, rows }: { progress: ProgressSummary; rows: LeaderboardRow[] }) {
  const total = Math.max(0, progress.total_points || 0);
  const taskPoints = progress.task_points || 0;
  const sessionPoints = progress.attendance_points || 0;
  const overallPercent = clampPercent(total, 90);
  const ringPercent = overallPercent;
  const circumference = 2 * Math.PI * 34;

  const { meAny, me, leader, tiedTop, secondPoints } = leaderContext(rows);
  const isGold = Boolean(me && me.displayRank === 1 && me.points > 0);

  let badge: string | null = null;
  if (meAny?.enrollment_status === 'left') badge = 'Left';
  else if (meAny?.enrollment_status === 'removed') badge = 'Removed';
  else if (me) badge = isGold ? '★ Rank #1' : `Rank #${me.displayRank}`;

  let gapText = '';
  if (total > 0 && leader) {
    if (me?.displayRank === 1) {
      if (tiedTop) gapText = 'Tied for #1';
      else if (secondPoints !== undefined) gapText = `Leading by ${leader.points - secondPoints} pts`;
    } else if (me) {
      gapText = `${Math.max(0, leader.points - me.points)} pts behind #1`;
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#0C4624] via-[#146C38] to-[#1E8A4C] p-4 text-white shadow-lg sm:p-6" aria-label="Your progress">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-emerald-50/90 sm:text-xs">Your Progress · 6 Weeks</p>
        {badge ? (
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold tabular-nums sm:text-xs ${isGold && badge === '★ Rank #1' ? 'bg-[#F59E0B] text-[#451A03]' : 'border border-white/25 bg-white/15 text-white'}`}>
            {badge}
          </span>
        ) : null}
      </div>

      <div className="mt-4 flex items-center gap-4 sm:gap-6">
        <div className="relative h-24 w-24 shrink-0 sm:h-28 sm:w-28" role="img" aria-label={`${total} of 90 points`}>
          <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="40" cy="40" r="34" fill="none" strokeWidth="8" className="stroke-white/20" />
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - ringPercent / 100)}
              className={isGold ? 'stroke-[#FDE047]' : 'stroke-[#86EFAC]'}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-extrabold tabular-nums sm:text-3xl">{total}</span>
            <span className="text-[10px] font-semibold text-emerald-50/80">of 90 pts</span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-3 sm:space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-xs font-semibold sm:text-sm">
              <span>Tasks</span>
              <span className="tabular-nums">{taskPoints} / 60</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-[#FDE047] transition-[width]" style={{ width: `${clampPercent(taskPoints, 60)}%` }} />
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-xs font-semibold sm:text-sm">
              <span>Sessions</span>
              <span className="tabular-nums">{sessionPoints} / 30</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-[#86EFAC] transition-[width]" style={{ width: `${clampPercent(sessionPoints, 30)}%` }} />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/20 pt-3 text-xs text-emerald-50 sm:text-sm">
        <span>Overall completion: <strong className="tabular-nums">{overallPercent}%</strong></span>
        {gapText ? <span className="text-right font-bold">{gapText}</span> : null}
      </div>
    </section>
  );
}
