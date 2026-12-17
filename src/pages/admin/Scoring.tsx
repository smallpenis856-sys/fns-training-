import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiSend } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, PageHeader, Skeleton, inputClass } from '../../components/ui';
import { downloadWorkbook } from '../../lib/export';

type ScoreRow = { trainee_id: string; full_name: string; username: string; task_points: number; session_points: number };
type WeekData = { week_start: string; entries: ScoreRow[] };
type ScoreTrainee = { trainee_id: string; full_name: string; username: string; weeks: ScoreRow[] };

const FIRST_BATCH_START = '2026-11-20';
function weekList() {
  const first = new Date(`${FIRST_BATCH_START}T12:00:00`);
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(first);
    date.setDate(first.getDate() + index * 7);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  });
}
function labelWeek(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`));
}

export default function Scoring() {
  const toast = useToast();
  const [trainees, setTrainees] = useState<ScoreTrainee[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const weeks = useMemo(() => weekList(), []);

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
    try { await downloadWorkbook([{ name: 'Six-week scores', rows }], `six-week-scores-${FIRST_BATCH_START}.xlsx`); }
    catch { toast.push('Could not export scores to Excel.', 'error'); }
  };

  const importScores = async (file: File) => {
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error('The file has no worksheet.');
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (!rows.length) throw new Error('The worksheet has no score rows.');
      const activeByUsername = new Map(trainees.map((trainee) => [trainee.username.trim().toLowerCase(), trainee]));
      const seen = new Set<string>();
      const updates = new Map<string, ScoreTrainee>();
      rows.forEach((row, rowIndex) => {
        const username = String(row.username || '').trim().toLowerCase();
        const trainee = activeByUsername.get(username);
        if (!trainee) throw new Error(`Row ${rowIndex + 2}: username “${String(row.username || '(blank)')}” is not an active trainee.`);
        if (seen.has(username)) throw new Error(`Row ${rowIndex + 2}: duplicate username “${username}”.`);
        seen.add(username);
        const updatedWeeks = trainee.weeks.map((week, index) => {
          const taskHeader = Object.keys(row).find((header) => new RegExp(`^Week ${index + 1}(?: \\([^)]*\\))? Task$`, 'i').test(header.trim()));
          const sessionHeader = Object.keys(row).find((header) => new RegExp(`^Week ${index + 1}(?: \\([^)]*\\))? Session$`, 'i').test(header.trim()));
          if (!taskHeader || !sessionHeader || row[taskHeader] === '' || row[sessionHeader] === '') throw new Error(`Row ${rowIndex + 2}: missing Week ${index + 1} Task or Session score.`);
          const task = Number(row[taskHeader]);
          const session = Number(row[sessionHeader]);
          if (!Number.isInteger(task) || task < 0 || task > 10 || !Number.isInteger(session) || session < 0 || session > 5) throw new Error(`Row ${rowIndex + 2}: Week ${index + 1} Task must be 0–10 and Session 0–5.`);
          return { ...week, task_points: task, session_points: session };
        });
        updates.set(trainee.trainee_id, { ...trainee, weeks: updatedWeeks });
      });
      setTrainees((current) => current.map((trainee) => updates.get(trainee.trainee_id) || trainee));
      toast.push(`Imported scores for ${updates.size} trainee${updates.size === 1 ? '' : 's'}. Review, then select Save all scores.`, 'success');
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not import scores.', 'error');
    }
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
    <Card className="p-4"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-semibold">First batch scoring · starts 20 Nov 2026</p><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => void exportScores()} disabled={loading || trainees.length === 0} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-800">Export scores to Excel</button><label className="cursor-pointer rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Import scores from Excel<input type="file" accept=".xlsx,.xls,.csv" className="sr-only" disabled={loading || busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void importScores(file); event.currentTarget.value = ''; }} /></label></div><p className="max-w-xl text-xs text-slate-500">Task scores are out of 10 per week; Session scores are out of 5 per week. The six-week maximum is Tasks /60, Sessions /30, Total /90.</p></div></Card>
    {loading ? <Skeleton className="h-64" /> : trainees.length === 0 ? <Card className="p-6 text-center text-sm text-slate-500">No active trainees found.</Card> : <Card className="overflow-hidden"><div className="overflow-auto"><table className="min-w-[1250px] w-full border-collapse text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800"><tr><th className="sticky left-0 z-10 bg-slate-50 px-3 py-3 dark:bg-slate-800" rowSpan={2}>Trainee</th>{weeks.map((week, index) => <th key={week} className="border-x border-slate-200 px-2 py-2 text-center dark:border-slate-700" colSpan={2}><span className="block font-extrabold">Week {index + 1}</span><span className="mt-0.5 block text-[10px] font-medium normal-case">{labelWeek(week)}</span></th>)}<th className="px-3 py-2 text-center" colSpan={3}>Six-week totals</th></tr><tr>{weeks.map((week) => <th key={`${week}-task`} className="border-x border-slate-200 px-2 pb-3 text-center dark:border-slate-700">Task /10</th>).flatMap((taskHeader, index) => [taskHeader, <th key={`${weeks[index]}-session`} className="border-x border-slate-200 px-2 pb-3 text-center dark:border-slate-700">Session /5</th>])}<th className="px-2 pb-3 text-center">Tasks /60</th><th className="px-2 pb-3 text-center">Sessions /30</th><th className="px-2 pb-3 text-center">Total /90</th></tr></thead><tbody>{trainees.map((trainee) => { const taskTotal = trainee.weeks.reduce((sum, week) => sum + week.task_points, 0); const sessionTotal = trainee.weeks.reduce((sum, week) => sum + week.session_points, 0); return <tr key={trainee.trainee_id} className="border-t border-slate-100 dark:border-slate-800"><td className="sticky left-0 z-10 bg-white px-3 py-2 dark:bg-slate-900"><div className="font-semibold">{trainee.full_name}</div><div className="text-xs text-slate-400">@{trainee.username}</div></td>{trainee.weeks.map((week, index) => <Fragment key={`${week.trainee_id}-${index}`}><td className="border-x border-slate-100 px-2 py-2 dark:border-slate-800"><input aria-label={`Week ${index + 1} Task score for ${trainee.full_name}`} className={`${inputClass} w-20`} type="number" min="0" max="10" step="1" value={week.task_points} onChange={(event) => updateScore(trainee.trainee_id, index, 'task_points', event.target.value)} /></td><td className="border-x border-slate-100 px-2 py-2 dark:border-slate-800"><input aria-label={`Week ${index + 1} Session score for ${trainee.full_name}`} className={`${inputClass} w-20`} type="number" min="0" max="5" step="1" value={week.session_points} onChange={(event) => updateScore(trainee.trainee_id, index, 'session_points', event.target.value)} /></td></Fragment>)}<td className="px-3 py-2 text-center font-semibold">{taskTotal}</td><td className="px-3 py-2 text-center font-semibold">{sessionTotal}</td><td className="px-3 py-2 text-center font-extrabold">{taskTotal + sessionTotal}</td></tr>; })}</tbody></table></div></Card>}
  </div>;
}
