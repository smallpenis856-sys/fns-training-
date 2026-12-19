import type { EventItem, ProgressSummary, Task } from '../../lib/types';

export function ProgressSection({ progress, tasks, events }: { progress: ProgressSummary; tasks: Task[]; events: EventItem[] }) {
  const approvedTasks = progress.approved_tasks;
  const taskPercent = tasks.length ? Math.min(100, Math.round((approvedTasks / tasks.length) * 100)) : 0;
  const sessions = events.filter((event) => ['learning_session', 'public_speaking_talk', 'workshop_other'].includes(event.type));
  const attendedSessions = sessions.filter((event) => event.my_attendance === 'present').length;
  const sessionPercent = sessions.length ? Math.min(100, Math.round((attendedSessions / sessions.length) * 100)) : 0;
  const overallPercent = tasks.length + sessions.length
    ? Math.round(((approvedTasks + attendedSessions) / (tasks.length + sessions.length)) * 100)
    : 0;
  const pointsEarned = progress.total_points;

  return (
    <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-700 p-5 text-white shadow-lg sm:p-7" aria-label="Your progress">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-100">Your progress</p>
        <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">{overallPercent}% complete</span>
      </div>
      <div className="mt-5 grid grid-cols-[auto_1fr] items-center gap-5 sm:gap-8">
        <div className="flex h-28 w-28 flex-col items-center justify-center rounded-full border-[8px] border-white/25 text-center sm:h-36 sm:w-36">
          <span className="text-3xl font-extrabold tabular-nums sm:text-4xl">{pointsEarned}</span>
          <span className="mt-1 text-xs text-emerald-100">points earned</span>
        </div>
        <div className="space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold"><span>Tasks</span><span className="tabular-nums">{approvedTasks} / {tasks.length}</span></div>
            <div className="h-3 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-emerald-200 transition-[width]" style={{ width: `${taskPercent}%` }} /></div>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold"><span>Sessions attended</span><span className="tabular-nums">{attendedSessions} / {sessions.length}</span></div>
            <div className="h-3 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-emerald-200 transition-[width]" style={{ width: `${sessionPercent}%` }} /></div>
          </div>
        </div>
      </div>
      <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/20 pt-4 text-sm text-emerald-50">
        <span>Overall completion: <strong>{overallPercent}%</strong></span>
        <span className="font-bold">{Math.max(0, 100 - overallPercent)}% to go</span>
      </div>
    </section>
  );
}
