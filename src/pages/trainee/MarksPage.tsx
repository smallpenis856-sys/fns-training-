import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { WEEKS, weekMax, weekTotal, type WeeklyMark } from '../../lib/marks';

interface MyMarksData {
  marks: WeeklyMark[];
  totals: { tasks: number; sessions: number; debates: number; overall: number };
}

export default function MarksPage() {
  const [data, setData] = useState<MyMarksData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
        <Skeleton className="mt-4 h-44" />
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

  return (
    <section aria-label="Marks">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Marks</h1>
      <Card className="mt-4 p-4 sm:p-5">
        <div className="flex flex-wrap gap-2">
          {WEEKS.map((week) => (
            <span key={week} className="inline-flex items-baseline gap-1.5 rounded-full border border-[#015420]/25 bg-white px-3 py-1.5 shadow-sm">
              <span className="text-xs font-semibold text-slate-500">Week {week}</span>
              <span className="text-sm font-extrabold tabular-nums text-[#01451b]">
                {weekTotal(byWeek.get(week), week)}
                <span className="font-semibold text-[#01451b]/50">/{weekMax(week)}</span>
              </span>
            </span>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-slate-100 pt-3 text-sm text-slate-600">
          <span>Tasks &amp; Assignments <strong className="tabular-nums text-[#01451b]">{totals.tasks}/60</strong></span>
          <span>Sessions <strong className="tabular-nums text-[#01451b]">{totals.sessions}/30</strong></span>
          <span>Debates <strong className="tabular-nums text-[#01451b]">{totals.debates}/10</strong></span>
          <span>Overall <strong className="tabular-nums text-[#01451b]">{totals.overall}/100</strong></span>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Sessions carry 5 marks each, based on attendance &amp; questions. Debates are marked in the final week (Week 6) only.
        </p>
      </Card>
    </section>
  );
}
