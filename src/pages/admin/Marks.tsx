import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../lib/api';
import { PERFORMANCE_MAX, SESSION_DEBATE_MAX, TASK_MAX, WEEKS, type WeeklyMark } from '../../lib/marks';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, PageHeader, Skeleton } from '../../components/ui';

interface GridTrainee {
  id: string;
  full_name: string;
  roll_number?: string | null;
}

type Field = 'task_marks' | 'session_marks' | 'debate_marks';
type WeekCells = Record<Field, string>;

const FIELD_MAX: Record<Field, number> = { task_marks: TASK_MAX, session_marks: SESSION_DEBATE_MAX, debate_marks: PERFORMANCE_MAX };
const FIELD_LABEL: Record<Field, string> = { task_marks: 'Task', session_marks: 'Sessions & Debate', debate_marks: 'Performance' };
const weekFields = (week: number): Field[] => (week === 6 ? ['task_marks', 'session_marks', 'debate_marks'] : ['task_marks', 'session_marks']);
const emptyWeek = (): WeekCells => ({ task_marks: '', session_marks: '', debate_marks: '' });

export default function Marks() {
  const { push } = useToast();
  const [trainees, setTrainees] = useState<GridTrainee[]>([]);
  const [cells, setCells] = useState<Record<string, Record<number, WeekCells>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savedRef = useRef<Record<string, number>>({});
  const pendingRef = useRef(0);

  const load = useCallback(async () => {
    try {
      setError('');
      const result = await apiGet<{ trainees: GridTrainee[]; marks: WeeklyMark[] }>('/api/trainees?action=marks');
      const list = result.trainees || [];
      const nextCells: Record<string, Record<number, WeekCells>> = {};
      const saved: Record<string, number> = {};
      for (const trainee of list) {
        nextCells[trainee.id] = {};
        for (const week of WEEKS) nextCells[trainee.id][week] = emptyWeek();
      }
      for (const mark of result.marks || []) {
        const byWeek = nextCells[mark.trainee_id];
        if (!byWeek || !byWeek[mark.week]) continue;
        byWeek[mark.week] = {
          task_marks: String(mark.task_marks),
          session_marks: String(mark.session_marks),
          debate_marks: mark.debate_marks === null ? '' : String(mark.debate_marks),
        };
        saved[`${mark.trainee_id}:${mark.week}:task_marks`] = mark.task_marks;
        saved[`${mark.trainee_id}:${mark.week}:session_marks`] = mark.session_marks;
        if (mark.debate_marks !== null) saved[`${mark.trainee_id}:${mark.week}:debate_marks`] = mark.debate_marks;
      }
      setTrainees(list);
      setCells(nextCells);
      savedRef.current = saved;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load marks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const cellValue = (traineeId: string, week: number, field: Field) => cells[traineeId]?.[week]?.[field] ?? '';
  const num = (value: string) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const setCell = (traineeId: string, week: number, field: Field, value: string) => {
    setCells((prev) => {
      const byWeek = { ...(prev[traineeId] || {}) };
      byWeek[week] = { ...(byWeek[week] || emptyWeek()), [field]: value };
      return { ...prev, [traineeId]: byWeek };
    });
  };

  const totalsFor = (traineeId: string) => {
    let tasks = 0;
    let sessions = 0;
    let performance = 0;
    for (const week of WEEKS) {
      tasks += num(cellValue(traineeId, week, 'task_marks'));
      sessions += num(cellValue(traineeId, week, 'session_marks'));
      if (week === 6) performance += num(cellValue(traineeId, week, 'debate_marks'));
    }
    return { tasks, sessionsDebate: sessions, performance, overall: tasks + sessions + performance };
  };

  const saveCell = async (traineeId: string, week: number, field: Field) => {
    const key = `${traineeId}:${week}:${field}`;
    const hasSaved = key in savedRef.current;
    const savedValue = savedRef.current[key] ?? 0;
    const draft = cellValue(traineeId, week, field).trim();
    const value = draft === '' ? 0 : Number(draft);
    const max = FIELD_MAX[field];
    if (!Number.isInteger(value) || value < 0 || value > max) {
      push(`${FIELD_LABEL[field]} marks for Week ${week} must be a whole number between 0 and ${max}.`, 'error');
      setCell(traineeId, week, field, hasSaved ? String(savedValue) : '');
      return;
    }
    if (value === savedValue) {
      setCell(traineeId, week, field, String(value));
      return;
    }
    pendingRef.current += 1;
    setSaving(true);
    try {
      await apiSend('/api/trainees?action=marks', 'POST', { traineeId, week, field, value });
      savedRef.current[key] = value;
      setCell(traineeId, week, field, String(value));
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not save marks.', 'error');
      setCell(traineeId, week, field, hasSaved ? String(savedValue) : '');
    } finally {
      pendingRef.current -= 1;
      if (pendingRef.current <= 0) setSaving(false);
    }
  };

  const renderInput = (trainee: GridTrainee, week: number, field: Field) => (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      max={FIELD_MAX[field]}
      step={1}
      placeholder="0"
      aria-label={`${trainee.full_name} Week ${week} ${FIELD_LABEL[field].toLowerCase()} marks (0 to ${FIELD_MAX[field]})`}
      className="w-14 rounded-md border border-slate-200 bg-white px-1 py-1 text-center text-sm tabular-nums outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
      value={cellValue(trainee.id, week, field)}
      onChange={(event) => setCell(trainee.id, week, field, event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => void saveCell(trainee.id, week, field)}
      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
    />
  );

  if (error && trainees.length === 0) {
    return (
      <>
        <PageHeader title="Marks" />
        <Card className="p-6">
          <p className="font-bold text-rose-700 dark:text-rose-300">We could not load the marks grid</p>
          <p className="mt-1 text-sm">{error}</p>
          <Button className="mt-4" size="sm" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Marks"
        subtitle="Tasks 0–10 every week, Sessions & Debate 0–5 every week, Performance 0–10 in Week 6. Edits save automatically."
        action={<span className="text-xs font-semibold text-slate-500">{saving ? 'Saving…' : 'All changes saved'}</span>}
      />
      {loading ? <Skeleton className="h-80" /> : trainees.length === 0 ? (
        <Card className="p-6 text-sm text-slate-500">No trainees found.</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th rowSpan={2} className="sticky left-0 z-20 border-r border-slate-200 bg-slate-50 px-4 py-2 text-left align-middle font-extrabold text-slate-700">Trainee</th>
                  {WEEKS.map((week) => (
                    <th key={week} colSpan={weekFields(week).length} className="border-b border-slate-100 px-2 py-2 text-center font-extrabold text-slate-700">Week {week}</th>
                  ))}
                  <th rowSpan={2} className="bg-[#eff8f1] px-3 py-2 text-center align-middle font-extrabold text-slate-700">Tasks<span className="block text-[10px] font-bold text-slate-400">/ 60</span></th>
                  <th rowSpan={2} className="bg-[#eff8f1] px-3 py-2 text-center align-middle font-extrabold text-slate-700">Sessions & Debate<span className="block text-[10px] font-bold text-slate-400">/ 30</span></th>
                  <th rowSpan={2} className="bg-[#eff8f1] px-3 py-2 text-center align-middle font-extrabold text-slate-700">Performance<span className="block text-[10px] font-bold text-slate-400">/ 10</span></th>
                  <th rowSpan={2} className="bg-[#def0e2] px-3 py-2 text-center align-middle font-extrabold text-[#01451b]">Total<span className="block text-[10px] font-bold text-[#01451b]/60">/ 100</span></th>
                </tr>
                <tr className="border-b border-slate-200 bg-white">
                  {WEEKS.flatMap((week) => weekFields(week).map((field) => (
                    <th key={`${week}-${field}`} className="px-2 py-1.5 text-center text-[10px] font-bold uppercase tracking-wide text-slate-400">{FIELD_LABEL[field]}</th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {trainees.map((trainee) => {
                  const totals = totalsFor(trainee.id);
                  return (
                    <tr key={trainee.id} className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2">
                        <span className="block font-semibold text-slate-800">{trainee.full_name}</span>
                        {trainee.roll_number ? <span className="block text-xs text-slate-400">{trainee.roll_number}</span> : null}
                      </td>
                      {WEEKS.flatMap((week) => weekFields(week).map((field) => (
                        <td key={`${week}-${field}`} className="px-1.5 py-1.5 text-center">{renderInput(trainee, week, field)}</td>
                      )))}
                      <td className="bg-[#eff8f1] px-3 py-2 text-center font-bold tabular-nums text-slate-700">{totals.tasks}</td>
                      <td className="bg-[#eff8f1] px-3 py-2 text-center font-bold tabular-nums text-slate-700">{totals.sessionsDebate}</td>
                      <td className="bg-[#eff8f1] px-3 py-2 text-center font-bold tabular-nums text-slate-700">{totals.performance}</td>
                      <td className="bg-[#def0e2] px-3 py-2 text-center font-extrabold tabular-nums text-[#01451b]">{totals.overall}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            Sessions & Debate carry 5 marks each week, based on attendance &amp; questions. Performance is marked in the final week (Week 6) only.
          </p>
        </Card>
      )}
    </>
  );
}
