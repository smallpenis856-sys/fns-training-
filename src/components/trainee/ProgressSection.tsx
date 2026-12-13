import { Award } from 'lucide-react';
import type { EventItem, ProgressSummary, Task } from '../../lib/types';
import { taskStatus } from '../../lib/taskStatus';
import { Card } from '../ui';

export function ProgressSection({ progress, tasks, events }: { progress: ProgressSummary; tasks: Task[]; events: EventItem[] }) {
  const pending = tasks.filter((task) => taskStatus(task) === 'pending' || taskStatus(task) === 'rejected').length;
  const onTime = tasks.flatMap((task) => task.submissions).filter((submission) => !submission.is_late).length;
  const submissions = tasks.flatMap((task) => task.submissions).length;
  const present = events.filter((event) => event.my_attendance === 'present').length;
  const attendanceRecorded = events.filter((event) => event.my_attendance !== null && event.my_attendance !== undefined).length;
  const percent = tasks.length ? Math.round((progress.approved_tasks / tasks.length) * 100) : 0;
  const metrics = [
    ['Course completion', `${percent}%`], ['Assignments', `${progress.approved_tasks} completed / ${tasks.length} total`],
    ['Pending assignments', pending], ['On-time submissions', `${onTime} of ${submissions}`],
    ['Attendance', `${present} present / ${attendanceRecorded} recorded`], ['Total points', progress.total_points],
    ['Task points', progress.task_points], ['Attendance points', progress.attendance_points],
    ['Late submissions', progress.late_count],
  ];
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-2"><Award className="h-5 w-5 text-teal-600" /><h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">Your progress</h2></div>
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-teal-600" style={{ width: `${percent}%` }} /></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{metrics.map(([label, value]) => <div key={label} className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p><p className="mt-1 text-lg font-extrabold text-slate-900 dark:text-slate-50">{value}</p></div>)}</div>
      <div className="mt-4 grid grid-cols-3 gap-3">{(['A', 'B', 'C'] as const).map((grade) => <div key={grade} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-800"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-sm font-extrabold text-white">{grade}</span><div><p className="text-lg font-extrabold text-slate-900 dark:text-slate-50">{progress.grade_counts[grade]}</p><p className="text-xs text-slate-500 dark:text-slate-400">Grade {grade}</p></div></div>)}</div>
    </Card>
  );
}
