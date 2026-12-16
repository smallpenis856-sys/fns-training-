import { Award, CheckCircle2, Clock3, Presentation, Zap } from 'lucide-react';
import type { EventItem, ProgressSummary, Task } from '../../lib/types';
import { taskStatus } from '../../lib/taskStatus';
import { Card } from '../ui';

export function ProgressSection({ progress, tasks, events }: { progress: ProgressSummary; tasks: Task[]; events: EventItem[] }) {
  const pending = tasks.filter((task) => taskStatus(task) === 'pending' || taskStatus(task) === 'rejected').length;
  const onTime = tasks.flatMap((task) => task.submissions).filter((submission) => !submission.is_late).length;
  const submissions = tasks.flatMap((task) => task.submissions).length;
  const sessions = events.filter((event) => ['learning_session', 'workshop_other'].includes(event.type)).length;
  const percent = tasks.length ? Math.round((progress.approved_tasks / tasks.length) * 100) : 0;
  const circumference = 2 * Math.PI * 17;
  const stats = [
    { label: 'Assignments', value: `${progress.approved_tasks} / ${tasks.length}`, detail: 'completed', Icon: CheckCircle2 },
    { label: 'Pending', value: pending, detail: 'tasks left', Icon: Clock3 },
    { label: 'On-Time', value: `${onTime} / ${submissions}`, detail: 'submissions', Icon: Zap },
    { label: 'Sessions', value: sessions, detail: 'available', Icon: Presentation },
  ];
  const points = [
    { label: 'Tasks', value: progress.task_points, detail: 'Ranked category', ranked: true },
    { label: 'Events', value: progress.event_points, detail: `Attendance · Separate · ${progress.event_attendance_count} attended`, ranked: false },
    { label: 'Sessions', value: progress.session_points, detail: 'Ranked category', ranked: true },
    { label: 'Speaking Topics', value: progress.speaking_topic_points, detail: 'Ranked category', ranked: true },
  ];
  const rankingPoints = progress.leaderboard_points ?? progress.total_points;

  return <Card className="p-4 sm:p-5">
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"><Award className="h-5 w-5" /></span>
        <div className="min-w-0"><h2 className="truncate text-lg font-extrabold text-slate-900 dark:text-slate-50">Your progress</h2><p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall completion</p></div>
      </div>
      <div className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center" role="img" aria-label={`Course completion ${percent}%`}>
        <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90"><circle cx="22" cy="22" r="17" fill="none" stroke="currentColor" strokeWidth="4" className="text-slate-100 dark:text-slate-800" /><circle cx="22" cy="22" r="17" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - percent / 100)} className="text-green-700 dark:text-green-400" /></svg>
        <span className="absolute inset-0 flex items-center justify-center text-[11px] font-extrabold leading-none tabular-nums text-green-800 dark:text-green-300">{percent}%</span>
      </div>
    </div>
    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true"><div className="h-full rounded-full bg-green-700 transition-[width] dark:bg-green-400" style={{ width: `${percent}%` }} /></div>

    <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-900/70 dark:bg-emerald-950/40"><span className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">Leaderboard Score</span><span className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-slate-50">{rankingPoints}</span></div>
    <div className="mt-2 grid grid-cols-2 gap-2.5">
      {points.map(({ label, value, detail, ranked }) => <div key={label} className={`min-w-0 rounded-2xl border p-2.5 ${ranked ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/30' : 'border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60'}`}>
        <p className={`truncate text-[10px] font-bold uppercase tracking-wide ${ranked ? 'text-emerald-800 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>{label}</p><p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">{value}</p><p className="mt-0.5 truncate text-[9px] text-slate-500 dark:text-slate-400">{detail}</p>
      </div>)}
    </div>

    <div className="mt-2.5 grid grid-cols-2 gap-2.5">
      {stats.map(({ label, value, detail, Icon }) => <div key={label} className="rounded-2xl border border-slate-200/80 p-3 dark:border-slate-800">
        <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400"><Icon className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" /><span className="text-[10px] font-bold uppercase tracking-wide">{label}</span></div>
        <p className="mt-1 text-lg font-bold leading-tight tabular-nums text-slate-900 dark:text-slate-50">{value}</p><p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">{detail}</p>
      </div>)}
    </div>

    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-3 dark:border-slate-800">
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Grades</span>
      {['A+', 'A', 'B', 'C', 'D', 'Pass'].map((grade) => <span key={grade} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200"><span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-slate-100 px-1 text-[10px] font-extrabold dark:bg-slate-800">{grade}</span>{progress.grade_counts[grade] || 0}</span>)}
      <span className="ml-auto text-[10px] font-medium text-slate-500 dark:text-slate-400">Late: {progress.late_count}</span>
    </div>
  </Card>;
}
