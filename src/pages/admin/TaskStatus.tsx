import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { WhatsAppIcon } from '../../components/WhatsAppIcon';
import { apiGet } from '../../lib/api';
import { formatDateTime, whatsappLink } from '../../lib/format';
import type { TaskStatusRow } from '../../lib/types';
import { Button, Card, EmptyState, PageHeader, Skeleton, inputClass } from '../../components/ui';
import { GradeChip, LateChip, StatusChip } from '../../components/StatusChip';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'late', label: 'Late' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
] as const;

type FilterKey = (typeof FILTERS)[number]['key'];

export default function TaskStatus() {
  const { taskId } = useParams();
  const [rows, setRows] = useState<TaskStatusRow[]>([]);
  const [title, setTitle] = useState('');
  const [deadline, setDeadline] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await apiGet<{
        task: { title: string; deadline: string };
        rows: TaskStatusRow[];
      }>(`/api/tasks?action=status&taskId=${taskId}`);
      setRows(data.rows);
      setTitle(data.task.title);
      setDeadline(data.task.deadline);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the status table.');
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    return rows.filter((row) => {
      if (query && !row.full_name.toLowerCase().includes(query.toLowerCase())) return false;
      if (filter === 'all') return true;
      if (filter === 'late') return row.is_late;
      if (filter === 'overdue') return row.overdue;
      return row.status === filter;
    });
  }, [rows, filter, query]);

  const counts = useMemo(() => {
    return {
      all: rows.length,
      pending: rows.filter((r) => r.status === 'pending').length,
      submitted: rows.filter((r) => r.status === 'submitted').length,
      late: rows.filter((r) => r.is_late).length,
      overdue: rows.filter((r) => r.overdue).length,
      approved: rows.filter((r) => r.status === 'approved').length,
      rejected: rows.filter((r) => r.status === 'rejected').length,
    };
  }, [rows]);

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" to="/admin/tasks" icon={<ArrowLeft className="h-4 w-4" />}>
        Back to tasks
      </Button>

      <PageHeader title={title || 'Task status'} subtitle={`Deadline ${formatDateTime(deadline)}`} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={`${inputClass} pl-10`}
            placeholder="Search trainee name"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`rounded-full px-3.5 py-2 text-sm font-semibold transition ${
              filter === item.key
                ? 'bg-teal-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {item.label} ({counts[item.key]})
          </button>
        ))}
      </div>

      {loading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <Card className="p-6 text-rose-700 dark:text-rose-300">{error}</Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState title="No trainees match this filter" />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Trainee</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Submissions</th>
                  <th className="px-4 py-3">Last submitted</th>
                  <th className="px-4 py-3">Grade</th>
                  <th className="px-4 py-3">Points</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((row) => (
                  <tr key={row.trainee_id}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-800 dark:text-slate-100">{row.full_name}</p>
                      <p className="text-xs text-slate-500">{row.username}</p>{(filter === 'pending' || filter === 'overdue') && (row.status === 'pending' || row.overdue) ? <a href={whatsappLink('', `Hi ${row.full_name}, reminder: ${title} deadline is tonight at 11:59 PM`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp reminder for ${row.full_name}`} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><WhatsAppIcon className="h-4 w-4"/> WhatsApp reminder</a> : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusChip status={row.status} size="sm" />
                        {row.is_late ? <LateChip size="sm" /> : null}
                        {row.overdue ? (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">
                            Overdue
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">{row.submissions}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                      {row.last_submitted_at ? formatDateTime(row.last_submitted_at) : '—'}
                    </td>
                    <td className="px-4 py-3">{row.grade ? <GradeChip grade={row.grade} /> : '—'}</td>
                    <td className="px-4 py-3">{row.points_awarded ?? '—'}</td>
                    <td className="px-4 py-3 text-right">
                      {row.latest_submission_id ? (
                        <Link
                          to={`/admin/review/${row.latest_submission_id}`}
                          className="text-xs font-bold text-teal-600 hover:underline"
                        >
                          Review
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
