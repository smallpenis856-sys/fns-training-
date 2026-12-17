import type { ProgressSummary, LeaderboardRow } from '../../lib/types';

const clampPercent = (value: number, maximum: number) => Math.max(0, Math.min(100, (value / maximum) * 100));

export function ProgressSection({ progress, rows }: { progress: ProgressSummary; rows: LeaderboardRow[] }) {
  const activeRows = rows.filter((row) => row.enrollment_status === 'active');
  const myActiveIndex = activeRows.findIndex((row) => row.is_me);
  const myRow = rows.find((row) => row.is_me);
  const activeRank = myActiveIndex >= 0 ? myActiveIndex + 1 : null;
  const isFirst = activeRank === 1 && progress.total_points > 0;
  const statusLabel = myRow?.enrollment_status === 'left'
    ? 'Left'
    : myRow?.enrollment_status === 'removed'
      ? 'Removed'
      : myRow?.enrollment_status !== 'active'
        ? 'Inactive'
        : `Rank #${activeRank ?? '—'}`;
  const completion = Math.round((progress.total_points / 90) * 100);
  const ringPercent = clampPercent(progress.total_points, 90);
  const circumference = 2 * Math.PI * 42;
  const ringColor = isFirst ? '#FDE047' : '#86EFAC';
  const toGo = Math.max(0, 90 - progress.total_points);

  return <section aria-labelledby="your-progress-heading" className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#0C4624] via-[#146C38] to-[#1E8A4C] p-4 text-white shadow-lg shadow-emerald-950/15 sm:p-5">
    <div className="flex items-center justify-between gap-3">
      <h2 id="your-progress-heading" className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-emerald-50/90">Your Progress · 6 Weeks</h2>
      <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${isFirst ? 'border-amber-200/70 bg-amber-100 text-amber-950 shadow-sm' : 'border-white/20 bg-white/10 text-white'}`}>
        {isFirst ? '★ Rank #1' : statusLabel}
      </span>
    </div>

    <div className="mt-4 flex min-w-0 items-center gap-4 sm:gap-6">
      <div className="relative h-[104px] w-[104px] shrink-0" role="img" aria-label={`${progress.total_points} of 90 points, ${completion}% overall completion`}>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="8" />
          <circle cx="50" cy="50" r="42" fill="none" stroke={ringColor} strokeWidth="8" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - ringPercent / 100)} className="transition-[stroke-dashoffset] duration-700" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[26px] font-black leading-none tabular-nums">{progress.total_points}</span>
          <span className="mt-1 text-[10px] font-semibold text-white/75">of 90 pts</span>
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-4">
        <ProgressBar label="Tasks" value={progress.task_points} maximum={60} />
        <ProgressBar label="Sessions" value={progress.session_points} maximum={30} />
      </div>
    </div>

    <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/20 pt-3 text-xs">
      <span className="font-medium text-white/80">Overall completion: <strong className="text-white">{completion}%</strong></span>
      <span className="shrink-0 font-bold text-white">{toGo} pts to go</span>
    </div>
  </section>;
}

function ProgressBar({ label, value, maximum }: { label: string; value: number; maximum: number }) {
  const percent = clampPercent(value, maximum);
  return <div>
    <div className="mb-1 flex items-center justify-between gap-2 text-xs">
      <span className="font-semibold text-white/90">{label}</span>
      <span className="font-bold tabular-nums text-white">{value} / {maximum}</span>
    </div>
    <div className="h-2 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={maximum} aria-valuenow={Math.max(0, Math.min(maximum, value))}>
      <div className="h-full rounded-full bg-emerald-200 transition-[width] duration-700" style={{ width: `${percent}%` }} />
    </div>
  </div>;
}
