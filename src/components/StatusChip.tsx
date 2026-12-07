import type { TaskStatus } from '../lib/types';

// Pending (yellow), Submitted (blue), Approved (green), Rejected (red), Late (orange)
const STYLES: Record<TaskStatus, string> = {
  pending:
    'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800',
  submitted:
    'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-800',
  approved:
    'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800',
  rejected:
    'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-800',
};

const LABELS: Record<TaskStatus, string> = {
  pending: 'Pending',
  submitted: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
};

export function StatusChip({ status, size = 'md' }: { status: TaskStatus; size?: 'sm' | 'md' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold ${
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs sm:text-sm'
      } ${STYLES[status]}`}
    >
      {LABELS[status]}
    </span>
  );
}

export function LateChip({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border border-orange-300 bg-orange-100 font-semibold text-orange-900 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200 ${
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs sm:text-sm'
      }`}
    >
      Late
    </span>
  );
}

export function GradeChip({ grade }: { grade: string | null }) {
  if (!grade) return null;
  const tone =
    grade === 'A'
      ? 'bg-emerald-600 text-white'
      : grade === 'B'
      ? 'bg-teal-600 text-white'
      : 'bg-amber-500 text-slate-950';
  return (
    <span
      className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-sm font-extrabold ${tone}`}
    >
      {grade}
    </span>
  );
}
