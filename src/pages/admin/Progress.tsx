import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Search, X } from 'lucide-react';
import { apiGet } from '../../lib/api';
import { downloadPdf, downloadWorkbook } from '../../lib/export';
import { formatDateTime } from '../../lib/format';
import type { SummaryRow } from '../../lib/types';
import { useToast } from '../../contexts/ToastContext';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Skeleton,
  inputClass,
} from '../../components/ui';
import { GradeChip, LateChip, StatusChip } from '../../components/StatusChip';

interface ProgressDetail {
  profile: {
    id: string;
    full_name: string;
    username: string;
    real_email: string;
    is_deleted: boolean;
  };
  summary: SummaryRow;
  tasks: {
    task_id: number;
    title: string;
    deadline: string;
    submissions: number;
    status: 'pending' | 'submitted' | 'approved' | 'rejected';
    grade: string | null;
    is_late: boolean;
    last_submitted_at: string | null;
    points: number;
    points_reason: string;
  }[];
  attendance: { event_id: number; title: string; type: string; starts_at: string; status: string }[];
}

export default function Progress() {
  const toast = useToast();
  const [rows, setRows] = useState<SummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<ProgressDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ summary: SummaryRow[] }>('/api/reports?type=summary');
      setRows(data.summary);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not load progress.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(
    () =>
      rows.filter((row) =>
        row.full_name.toLowerCase().includes(query.trim().toLowerCase())
      ),
    [rows, query]
  );

  const openDetail = async (traineeId: string) => {
    setDetailLoading(true);
    try {
      const data = await apiGet<ProgressDetail>(
        `/api/reports?type=progress&traineeId=${traineeId}`
      );
      setDetail(data);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not load the profile.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const exportExcel = async () => {
    await downloadWorkbook(
      [
        {
          name: 'Trainee progress',
          rows: rows.map((row) => ({
            Name: row.full_name,
            Username: row.username,
            Email: row.real_email,
            'Assigned tasks': row.assigned_tasks,
            'Approved tasks': row.approved_tasks,
            Submissions: row.submitted_count,
            Late: row.late_count,
            Rejected: row.rejected_count,
            'Grade A': row.grade_counts.A,
            'Grade B': row.grade_counts.B,
            'Grade C': row.grade_counts.C,
            'Events attended': row.attendance_present,
            'Task points': row.task_points,
            'Event points': row.event_points,
            'Session points': row.session_points,
            'Speaking Topic points': row.speaking_topic_points,
            'Attendance points': row.attendance_points,
            'Leaderboard score': row.leaderboard_points ?? row.total_points,
            Status: row.is_deleted ? 'Deleted' : 'Active',
          })),
        },
      ],
      `trainee-progress-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const exportPdf = async () => {
    await downloadPdf({
      title: 'Trainee progress report',
      subtitle: `Generated ${formatDateTime(new Date().toISOString())} (Asia/Karachi)`,
      head: ['Trainee', 'Approved', 'Late', 'A', 'B', 'C', 'Events · separate', 'Leaderboard score'],
      body: rows.map((row) => [
        row.full_name,
        `${row.approved_tasks}/${row.assigned_tasks}`,
        row.late_count,
        row.grade_counts.A,
        row.grade_counts.B,
        row.grade_counts.C,
        row.attendance_present,
        row.leaderboard_points ?? row.total_points,
      ]),
      filename: `trainee-progress-${new Date().toISOString().slice(0, 10)}.pdf`,
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Progress & reports"
        subtitle="Overall grade summary for every trainee, including deleted ones whose history is kept."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<FileSpreadsheet className="h-4 w-4" />}
              onClick={() => void exportExcel()}
            >
              Excel
            </Button>
            <Button variant="secondary" size="sm" icon={<Download className="h-4 w-4" />} onClick={() => void exportPdf()}>
              PDF
            </Button>
          </div>
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className={`${inputClass} pl-10`}
          placeholder="Search trainee"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {loading ? (
        <Skeleton className="h-64" />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState title="No trainees found" />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Trainee</th>
                  <th className="px-4 py-3">Approved</th>
                  <th className="px-4 py-3">Late</th>
                  <th className="px-4 py-3">Grades</th>
                  <th className="px-4 py-3">Events · separate</th>
                  <th className="px-4 py-3">Leaderboard score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((row) => (
                  <tr
                    key={row.trainee_id}
                    onClick={() => void openDetail(row.trainee_id)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-800 dark:text-slate-100">
                        {row.full_name}
                        {row.is_deleted ? (
                          <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                            deleted
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-slate-500">{row.username}</p>
                    </td>
                    <td className="px-4 py-3">
                      {row.approved_tasks}/{row.assigned_tasks}
                    </td>
                    <td className="px-4 py-3">{row.late_count}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-semibold">
                        A {row.grade_counts.A} · B {row.grade_counts.B} · C {row.grade_counts.C}
                      </span>
                    </td>
                    <td className="px-4 py-3">{row.attendance_present}</td>
                    <td className="px-4 py-3 font-bold text-teal-700 dark:text-teal-300">
                      {row.total_points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {detailLoading ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50">
          <Card className="p-6">
            <Skeleton className="h-32 w-64" />
          </Card>
        </div>
      ) : null}

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? detail.profile.full_name : 'Trainee'}
        size="xl"
      >
        {detail ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Approved', value: detail.summary.approved_tasks },
                { label: 'Late', value: detail.summary.late_count },
                { label: 'Events attended', value: detail.summary.attendance_present },
                { label: 'Tasks points', value: detail.summary.task_points },
                { label: 'Events points · separate', value: detail.summary.event_points },
                { label: 'Sessions points', value: detail.summary.session_points },
                { label: 'Speaking Topics points', value: detail.summary.speaking_topic_points },
                { label: 'Leaderboard score', value: detail.summary.leaderboard_points ?? detail.summary.total_points },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl bg-slate-50 p-3 text-center dark:bg-slate-800/60"
                >
                  <p className="text-xl font-extrabold">{item.value}</p>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {item.label}
                  </p>
                </div>
              ))}
            </div>

            <div>
              <h3 className="mb-2 text-sm font-bold">Tasks</h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2">Task</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Grade</th>
                      <th className="px-3 py-2">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {detail.tasks.map((task) => (
                      <tr key={task.task_id}>
                        <td className="px-3 py-2">
                          <p className="font-semibold">{task.title}</p>
                          <p className="text-xs text-slate-500">
                            Due {formatDateTime(task.deadline)}
                          </p>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1.5">
                            <StatusChip status={task.status} size="sm" />
                            {task.is_late ? <LateChip size="sm" /> : null}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          {task.grade ? <GradeChip grade={task.grade} /> : '—'}
                        </td>
                        <td className="px-3 py-2">
                          <span className="font-bold">{task.points}</span>
                          {task.points_reason ? (
                            <span className="block text-[11px] text-slate-500">
                              {task.points_reason}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-bold">Attendance</h3>
              {detail.attendance.length === 0 ? (
                <p className="text-sm text-slate-500">No attendance recorded.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detail.attendance.map((item) => (
                    <li
                      key={item.event_id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-sm dark:border-slate-800"
                    >
                      <span className="min-w-0 flex-1 truncate font-semibold">{item.title}</span>
                      <span className="text-xs text-slate-500">
                        {formatDateTime(item.starts_at)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold capitalize ${
                          item.status === 'present'
                            ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                            : 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200'
                        }`}
                      >
                        {item.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {detail ? (
        <button
          type="button"
          onClick={() => setDetail(null)}
          className="hidden"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}
