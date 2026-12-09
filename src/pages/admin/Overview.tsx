import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  ClipboardList,
  FileCheck2,
  Users,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import { activityLabel, eventTypeLabel, formatDateTime } from '../../lib/format';
import type { AdminDashboardData } from '../../lib/types';
import { Button, Card, PageHeader, Skeleton, StatCard } from '../../components/ui';
import { LateChip } from '../../components/StatusChip';

export default function Overview() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [storageBytes, setStorageBytes] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const [dashboard, storage] = await Promise.all([apiGet<AdminDashboardData>('/api/dashboard'), apiGet<{ storage: { supabase_bytes: number } }>('/api/admin?section=storage')]);
      setData(dashboard);
      setStorageBytes(storage.storage.supabase_bytes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // Reminders are automatic. When the Admin Officer opens the dashboard we
    // also nudge the reminder sweep (it runs at most once an hour).
    try {
      const last = Number(sessionStorage.getItem('internship.sweep') || 0);
      if (Date.now() - last > 3600000) {
        sessionStorage.setItem('internship.sweep', String(Date.now()));
        void apiSend('/api/admin?action=email-sweep', 'POST', {}).catch(() => {});
      }
    } catch {
      /* ignore */
    }
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-48" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-6">
        <p className="font-bold text-rose-700 dark:text-rose-300">{error || 'No data'}</p>
        <Button className="mt-3" size="sm" onClick={() => void load()}>
          Try again
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        subtitle={`${data.settings.program_name} · ${data.settings.batch_name}`}
        action={
          <Button variant="secondary" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>
            Refresh
          </Button>
        }
      />

      {storageBytes !== null && storageBytes >= 800 * 1024 * 1024 ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"><div><p className="font-extrabold">Storage is at or above 80% of the 1 GB Supabase limit</p><p className="text-sm">Review or remove files before storage runs out.</p></div><Link to="/admin/settings?tab=storage" className="rounded-lg bg-amber-700 px-3 py-2 text-sm font-bold text-white">Manage Storage</Link></div> : null}

      <Card className="p-5"><h2 className="mb-3 text-base font-extrabold">Trainees needing follow-up</h2>{(data.at_risk || []).length ? <ul className="space-y-2">{(data.at_risk || []).map((row) => <li key={row.username} className="flex flex-wrap justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/30"><span className="font-semibold">{row.name} <span className="font-normal text-slate-500">(@{row.username})</span></span><span className="text-amber-800 dark:text-amber-300">{row.reason}</span></li>)}</ul> : <p className="text-sm text-slate-500">No trainees currently meet these follow-up criteria.</p>}</Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total trainees"
          value={data.counts.trainees}
          icon={<Users className="h-5 w-5" />}
          onClick={() => undefined}
        />
        <StatCard
          label="Active tasks"
          value={data.counts.active_tasks}
          icon={<ClipboardList className="h-5 w-5" />}
        />
        <StatCard
          label="Pending reviews"
          value={data.counts.pending_reviews}
          icon={<FileCheck2 className="h-5 w-5" />}
          tone={data.counts.pending_reviews > 0 ? 'warn' : 'default'}
        />
        <StatCard
          label="Overdue"
          value={data.counts.overdue}
          icon={<AlertTriangle className="h-5 w-5" />}
          tone={data.counts.overdue > 0 ? 'warn' : 'good'}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">Today</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {formatDateTime(data.serverNow)}
            </span>
          </div>

          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Deadlines today
              </p>
              {data.today.deadlines.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">No deadlines today.</p>
              ) : (
                <ul className="space-y-2">
                  {data.today.deadlines.map((task) => (
                    <li
                      key={task.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <span className="text-sm font-semibold">{task.title}</span>
                      <Link
                        to={`/admin/tasks/${task.id}`}
                        className="text-xs font-bold text-teal-600 hover:underline"
                      >
                        Status
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Today’s events
              </p>
              {data.today.events.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">No events today.</p>
              ) : (
                <ul className="space-y-2">
                  {data.today.events.map((event) => (
                    <li
                      key={event.id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <CalendarDays className="h-4 w-4 text-teal-600" />
                      <span className="text-sm font-semibold">{event.title}</span>
                      <span className="ml-auto text-xs text-slate-500">
                        {eventTypeLabel(event.type)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
              Pending reviews
            </h2>
            <Link
              to="/admin/review"
              className="inline-flex items-center gap-1 text-xs font-bold text-teal-600 hover:underline"
            >
              Open queue <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {data.today.pending.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Nothing waiting for review.
            </p>
          ) : (
            <ul className="space-y-2">
              {data.today.pending.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/admin/review/${item.id}`}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 hover:border-teal-400 dark:border-slate-800"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-100">
                        {item.trainee}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {item.task} · {formatDateTime(item.submitted_at)}
                      </p>
                    </div>
                    {item.is_late ? <LateChip size="sm" /> : null}
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
            Recent activity
          </h2>
          <Link to="/admin/activity" className="text-xs font-bold text-teal-600 hover:underline">
            Full log
          </Link>
        </div>
        {data.recent_activity.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">No activity yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.recent_activity.map((row) => (
              <li key={row.id} className="py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {activityLabel(row.action)}
                  </span>
                  <span className="text-xs text-slate-400">{formatDateTime(row.created_at)}</span>
                </div>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-200 break-anywhere">
                  {row.detail}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
