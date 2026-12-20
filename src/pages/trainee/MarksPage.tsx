import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { PERFORMANCE_MAX, SESSION_DEBATE_MAX, TASK_MAX, WEEKS, weekMax, weekTotal, type WeeklyMark } from '../../lib/marks';

interface MyMarksData {
  marks: WeeklyMark[];
  totals: { tasks: number; sessionsDebate: number; performance: number; overall: number };
}

export default function MarksPage() {
  const [data, setData] = useState<MyMarksData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openWeek, setOpenWeek] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setError('');
      setData(await apiGet<MyMarksData>('/api/dashboard?part=marks'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your marks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (loading) {
    return (
      <section aria-label="Marks">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Marks</h1>
        <Skeleton className="mt-4 h-24" />
        <Skeleton className="mt-3 h-28" />
      </section>
    );
  }

  if (error || !data) {
    return (
      <section aria-label="Marks">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Marks</h1>
        <Card className="mt-4 p-6">
          <p className="font-bold text-rose-700 dark:text-rose-300">We could not load your marks</p>
          <p className="mt-1 text-sm">{error || 'No marks data available.'}</p>
          <Button className="mt-4" size="sm" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Card>
      </section>
    );
  }

  const byWeek = new Map(data.marks.map((mark) => [mark.week, mark]));
  const { totals } = data;
  const recordedWeeks = WEEKS.filter((week) => byWeek.has(week));

  return (
    <section aria-label="Marks">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Marks</h1>
      <div className="mt-4 rounded-2xl border border-[#146C38]/25 bg-[#EFF8F1] px-4 py-3.5 shadow-sm">
        <div className="flex flex-wrap gap-x-7 gap-y-3">
          {[
            { label: 'Tasks & Assignments', value: `${totals.tasks}/60` },
            { label: 'Sessions & Debate', value: `${totals.sessionsDebate}/30` },
            { label: 'Performance', value: `${totals.performance}/10` },
            { label: 'Overall', value: `${totals.overall}/100` },
          ].map((item) => (
            <div key={item.label}>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#146C38]/70">{item.label}</p>
              <p className="mt-0.5 text-lg font-extrabold leading-tight tabular-nums text-[#01451b]">{item.value}</p>
            </div>
          ))}
        </div>
      </div>
      <Card className="mt-3 p-4 sm:p-5">
        {recordedWeeks.length === 0 ? (
          <p className="text-sm text-slate-500">Your marks will appear here once they are entered by your Admin Officer.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2.5 sm:gap-3">
              {recordedWeeks.map((week) => {
                const isOpen = openWeek === week;
                return (
                  <button
                    key={week}
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenWeek(isOpen ? null : week)}
                    className={`inline-flex min-w-[104px] flex-col items-center justify-center rounded-2xl border px-4 py-3 shadow-sm transition active:scale-95 ${isOpen ? 'border-[#146C38] bg-[#146C38]' : 'border-[#146C38]/30 bg-[#EFF8F1] hover:bg-[#146C38]/10'}`}
                  >
                    <span className={`text-xs font-bold uppercase tracking-widest ${isOpen ? 'text-white/75' : 'text-[#146C38]/70'}`}>Week {week}</span>
                    <span className={`mt-1.5 text-2xl font-extrabold leading-none tabular-nums ${isOpen ? 'text-white' : 'text-[#01451b]'}`}>
                      {weekTotal(byWeek.get(week), week)}
                      <span className={`text-sm font-semibold ${isOpen ? 'text-white/60' : 'text-[#01451b]/50'}`}>/{weekMax(week)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {openWeek !== null && byWeek.has(openWeek) ? (
              <div className="mt-4 rounded-2xl border border-[#146C38]/25 bg-[#EFF8F1] px-4 py-3.5">
                <p className="text-xs font-bold uppercase tracking-widest text-[#146C38]/70">Week {openWeek} breakdown</p>
                <div className="mt-2.5 flex flex-wrap gap-x-7 gap-y-3">
                  {[
                    { label: 'Tasks & Assignments', value: `${byWeek.get(openWeek)?.task_marks ?? 0}/${TASK_MAX}` },
                    { label: 'Sessions & Debate', value: `${byWeek.get(openWeek)?.session_marks ?? 0}/${SESSION_DEBATE_MAX}` },
                    ...(openWeek === 6 ? [{ label: 'Performance', value: `${byWeek.get(openWeek)?.debate_marks ?? 0}/${PERFORMANCE_MAX}` }] : []),
                    { label: 'Total', value: `${weekTotal(byWeek.get(openWeek), openWeek)}/${weekMax(openWeek)}` },
                  ].map((item) => (
                    <div key={item.label}>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#146C38]/70">{item.label}</p>
                      <p className="mt-0.5 text-lg font-extrabold leading-tight tabular-nums text-[#01451b]">{item.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">Tap any week above to see its breakdown.</p>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
