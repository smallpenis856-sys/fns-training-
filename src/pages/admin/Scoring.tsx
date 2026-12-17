import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiSend } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, PageHeader, Skeleton, inputClass } from '../../components/ui';
import { downloadWorkbook } from '../../lib/export';

type ScoreRow = { trainee_id: string; full_name: string; username: string; task_points: number; session_points: number };
type WeekData = { week_start: string; entries: ScoreRow[] };
type ScoreTrainee = { trainee_id: string; full_name: string; username: string; weeks: ScoreRow[] };

function mondayOf(date: Date) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return copy;
}
function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function weekList(anchor: string) {
  const current = mondayOf(new Date(`${anchor}T12:00:00`));
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(current);
    date.setDate(current.getDate() - (5 - index) * 7);
    return dateKey(date);
  });
}
function labelWeek(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`));
}

export default function Scoring() {
  const toast = useToast();
  const [anchor, setAnchor] = useState(() => dateKey(mondayOf(new Date())));
  const [trainees, setTrainees] = useState<ScoreTrainee[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const weeks = useMemo(() => weekList(anchor), [anchor]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const responses = await Promise.all(weeks.map((week) => apiGet<WeekData>(`/api/trainees?action=weekly-points&weekStart=${week}`)));
      const merged = new Map<string, ScoreTrainee>();
      responses.forEach((response, weekIndex) => {
        response.entries.forEach((entry) => {
          if (!merged.has(entry.trainee_id)) merged.set(entry.trainee_id, { trainee_id: entry.trainee_id, full_name: entry.full_name, username: entry.username, weeks: [] });
          merged.get(entry.trainee_id)!.weeks[weekIndex] = { ...entry };
        });
      });
      setTrainees([...merged.values()].map((trainee) => ({ ...trainee, weeks: weeks.map((week, index) => trainee.weeks[index] || { trainee_id: trainee.trainee_id, full_name: trainee.full_name, username: trainee.username, task_points: 0, session_points: 0 }) })));
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not load six-week scores.', 'error');
      setTrainees([]);
    } finally { setLoading(false); }
  }, [toast, weeks]);

  useEffect(() => { void load(); }, [load]);

  const updateScore = (traineeId: string, weekIndex: number, key: 'task_points' | 'session_points', value: string) => {
    const score = value === '' ? 0 : Number(value);
    setTrainees((current) => current.map((trainee) => trainee.trainee_id !== traineeId ? trainee : { ...trainee, weeks: trainee.weeks.map((week, index) => index !== weekIndex ? week : { ...week, [key]: score }) }));
  };

  const exportScores = async () => {
    const rows = trainees.map((trainee) => {
      const taskTotal = trainee.weeks.reduce((sum, week) => sum + week.task_points, 0);
      const sessionTotal = trainee.weeks.reduce((sum, week) => sum + week.session_points, 0);
      return {
        username: trainee.username,
        full_name: trainee.full_name,
        ...Object.fromEntries(trainee.weeks.flatMap((week, index) => [[`Week ${index + 1} (${labelWeek(weeks[index])}) Task`, week.task_points], [`Week ${index + 1} (${labelWeek(weeks[index])}) Session`, week.session_points]])),
        'Tasks /60': taskTotal,
        'Sessions /30': sessionTotal,
        'Total /90': taskTotal + sessionTotal,
      };
    });
    try { await downloadWorkbook([{ name: 'Six-week scores', rows }], `six-week-scores-${anchor}.xlsx`); }
    catch { toast.push('Could not export scores to Excel.', 'error'); }
  };

  const save = async () => {
    if (trainees.some((trainee) => trainee.weeks.some((week) => !Number.isInteger(week.task_points) || week.task_points < 0 || week.task_points > 10 || !Number.isInteger(week.session_points) || week.session_points < 0 || week.session_points > 5))) {
      toast.push('Each week must have Task scores 0–10 and Session scores 0–5.', 'error');
      return;
    }
    setBusy(true);
    try {
      await Promise.all(weeks.map((week, index) => apiSend('/api/trainees?action=weekly-points', 'POST', { week_start: week, entries: trainees.map((trainee) => trainee.weeks[index]) })));
      toast.push('Six-week scoring saved.', 'success');
      await load();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not save six-week scores.', 'error');
    } finally { setBusy(false); }
  };

  return <div className="space-y-5">
    <PageHeader title="Six-week scoring" subtitle="Enter each active trainee’s weekly Task and Session scores. Weekly entries replace the same-week task and session activity in totals." action={<div className="flex items-center gap-3"><span className="text-xs font-semibold text-slate-500">{loading ? 'Loading trainees…' : `${trainees.length} active trainees`}</span><Button loading={busy} disabled={loading || trainees.length === 0} onClick={() => void save()}>Save all scores</Button></div>} />
    <Card className="p-4"><div className="flex flex-wrap items-end justify-between gap-3"><label className="block text-sm font-semibold">Six-week period ends on the selected week<input aria-label="Final week of scoring period" type="date" className={`${inputClass} mt-1`} value={anchor} onChange={(event) => { if (event.target.value) setAnchor(dateKey(mondayOf(new Date(`${event.target.value}T12:00:00`)))); }} /></label><button type="button" onClick={() => void exportScores()} disabled={loading || trainees.length === 0} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-800">Export scores to Excel</button><p className="max-w-xl text-xs text-slate-500">Task scores are out of 10 per week; Session scores are out of 5 per week. The six-week maximum is Tasks /60, Sessions /30, Total /90.</p></div></Card>
    {loading ? <Skeleton className="h-64" /> : trainees.length === 0 ? <Card className="p-6 text-center text-sm text-slate-500">No active trainees found.</Card> : <Card className="overflow-hidden"><div className="overflow-auto"><table className="min-w-[1250px] w-full border-collapse text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800"><tr><th className="sticky left-0 z-10 bg-slate-50 px-3 py-3 dark:bg-slate-800" rowSpan={2}>Trainee</th>{weeks.map((week, index) => <th key={week} className="border-x border-slate-200 px-2 py-2 text-center dark:border-slate-700" colSpan={2}><span className="block font-extrabold">Week {index + 1}</span><span className="mt-0.5 block text-[10px] font-medium normal-case">{labelWeek(week)}</span></th>)}<th className="px-3 py-2 text-center" colSpan={3}>Six-week totals</th></tr><tr>{weeks.map((week) => <th key={`${week}-task`} className="border-x border-slate-200 px-2 pb-3 text-center dark:border-slate-700">Task /10</th>).flatMap((taskHeader, index) => [taskHeader, <th key={`${weeks[index]}-session`} className="border-x border-slate-200 px-2 pb-3 text-center dark:border-slate-700">Session /5</th>])}<th className="px-2 pb-3 text-center">Tasks /60</th><th className="px-2 pb-3 text-center">Sessions /30</th><th className="px-2 pb-3 text-center">Total /90</th></tr></thead><tbody>{trainees.map((trainee) => { const taskTotal = trainee.weeks.reduce((sum, week) => sum + week.task_points, 0); const sessionTotal = trainee.weeks.reduce((sum, week) => sum + week.session_points, 0); return <tr key={trainee.trainee_id} className="border-t border-slate-100 dark:border-slate-800"><td className="sticky left-0 z-10 bg-white px-3 py-2 dark:bg-slate-900"><div className="font-semibold">{trainee.full_name}</div><div className="text-xs text-slate-400">@{trainee.username}</div></td>{trainee.weeks.map((week, index) => <Fragment key={`${week.trainee_id}-${index}`}><td className="border-x border-slate-100 px-2 py-2 dark:border-slate-800"><input aria-label={`Week ${index + 1} Task score for ${trainee.full_name}`} className={`${inputClass} w-20`} type="number" min="0" max="10" step="1" value={week.task_points} onChange={(event) => updateScore(trainee.trainee_id, index, 'task_points', event.target.value)} /></td><td className="border-x border-slate-100 px-2 py-2 dark:border-slate-800"><input aria-label={`Week ${index + 1} Session score for ${trainee.full_name}`} className={`${inputClass} w-20`} type="number" min="0" max="5" step="1" value={week.session_points} onChange={(event) => updateScore(trainee.trainee_id, index, 'session_points', event.target.value)} /></td></Fragment>)}<td className="px-3 py-2 text-center font-semibold">{taskTotal}</td><td className="px-3 py-2 text-center font-semibold">{sessionTotal}</td><td className="px-3 py-2 text-center font-extrabold">{taskTotal + sessionTotal}</td></tr>; })}</tbody></table></div></Card>}
  </div>;
}
