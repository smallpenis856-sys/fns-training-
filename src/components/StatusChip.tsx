import { BadgeCheck, Clock3, FileSearch, Flame, XCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { TaskStatus } from '../lib/types';

type ChipStyle = { label: string; Icon: LucideIcon; color: string };

const STATUS_CHIPS: Record<TaskStatus, ChipStyle> = {
  pending: {
    label: 'Pending',
    Icon: Clock3,
    color: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  },
  submitted: {
    label: 'Submitted',
    Icon: FileSearch,
    color: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  approved: {
    label: 'Approved',
    Icon: BadgeCheck,
    color: 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300',
  },
  rejected: {
    label: 'Rejected',
    Icon: XCircle,
    color: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
};

function chipSize(size: 'sm' | 'md') {
  return size === 'sm'
    ? 'min-h-7 gap-1.5 px-2.5 py-1 text-[11px]'
    : 'min-h-9 gap-2 px-3 py-1.5 text-xs sm:text-sm';
}

export function StatusChip({ status, size = 'md' }: { status: TaskStatus; size?: 'sm' | 'md' }) {
  const { label, Icon, color } = STATUS_CHIPS[status];
  return (
    <span className={`inline-flex items-center rounded-full font-semibold ${chipSize(size)} ${color}`}>
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
      {label}
    </span>
  );
}

export function LateChip({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full bg-orange-100 font-semibold text-orange-800 dark:bg-orange-950/60 dark:text-orange-300 ${chipSize(size)}`}
    >
      <Flame className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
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
      className={`inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1 text-sm font-extrabold ${tone}`}
    >
      {grade}
    </span>
  );
}
