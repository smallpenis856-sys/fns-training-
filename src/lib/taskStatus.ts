import type { Submission, Task, TaskStatus } from './types';

export function taskStatus(task: Task): TaskStatus {
  const subs = task.submissions || [];
  if (subs.some((s) => s.status === 'approved')) return 'approved';
  if (subs.some((s) => s.status === 'submitted')) return 'submitted';
  if (subs.some((s) => s.status === 'rejected')) return 'rejected';
  return 'pending';
}

export function latestSubmission(task: Task): Submission | null {
  const subs = task.submissions || [];
  return subs.length > 0 ? subs[0] : null;
}

export function isOverdue(task: Task, now: number): boolean {
  return new Date(task.deadline).getTime() < now && (task.submissions || []).length === 0;
}

export interface TaskBuckets {
  current: Task | null;
  attention: Task[];
  history: Task[];
}

/**
 * Current week task = the assigned task with the nearest upcoming deadline.
 * If every deadline has passed, the most recent not-yet-approved task becomes
 * the current one so the trainee always has something to act on.
 */
export function bucketTasks(tasks: Task[], now: number): TaskBuckets {
  const sorted = [...tasks].sort(
    (a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime()
  );
  const upcoming = sorted.filter((t) => new Date(t.deadline).getTime() >= now);
  const current =
    upcoming[0] ||
    [...sorted]
      .reverse()
      .find((t) => taskStatus(t) !== 'approved') ||
    sorted[sorted.length - 1] ||
    null;

  const attention: Task[] = [];
  const history: Task[] = [];

  sorted.forEach((task) => {
    if (current && task.id === current.id) return;
    const status = taskStatus(task);
    const overdue = isOverdue(task, now);
    if (status === 'pending' || status === 'rejected' || overdue) attention.push(task);
    else history.push(task);
  });

  return { current, attention, history: history.reverse() };
}
