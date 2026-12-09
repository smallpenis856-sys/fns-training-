import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, MessageCircle, RefreshCw, AlertCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiGet } from '../lib/api';
import { useNow } from '../lib/useNow';
import { bucketTasks, isOverdue, taskStatus } from '../lib/taskStatus';
import { countdown, whatsappLink } from '../lib/format';
import type { TraineeDashboardData } from '../lib/types';
import { Button, Card, Skeleton } from '../components/ui';
import { BrandMark } from '../components/BrandMark';
import { InstallPrompt } from '../components/InstallPrompt';
import { NotificationBell } from '../components/NotificationBell';
import type { Notice } from '../components/NotificationBell';
import { TaskCard } from '../components/trainee/TaskCard';
import { EventsSection } from '../components/trainee/EventsSection';
import { ProgressSection } from '../components/trainee/ProgressSection';
import { LeaderboardSection } from '../components/trainee/LeaderboardSection';

const PROGRAM_WEEKS = 8;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export default function TraineeDashboard() {
  const { profile, settings, logout } = useAuth();
  const [data, setData] = useState<TraineeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const now = useNow(30000);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const load = useCallback(async () => {
    try {
      setError('');
      const result = await apiGet<TraineeDashboardData>('/api/dashboard');
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const buckets = useMemo(
    () => (data ? bucketTasks(data.tasks, now) : { current: null, attention: [], history: [] }),
    [data, now]
  );
  const journey = useMemo(() => {
    const taskStart = data?.tasks.reduce(
      (earliest, task) => Math.min(earliest, new Date(task.created_at).getTime()),
      Number.POSITIVE_INFINITY
    );
    const start = taskStart !== undefined && Number.isFinite(taskStart) ? taskStart : now;
    const week = Math.max(1, Math.min(PROGRAM_WEEKS, Math.floor(Math.max(0, now - start) / WEEK_MS) + 1));
    return { week, percent: Math.floor((week / PROGRAM_WEEKS) * 100) };
  }, [data, now]);

  const notices: Notice[] = useMemo(() => {
    if (!data) return [];
    const list: Notice[] = [];
    data.tasks.forEach((task) => {
      const status = taskStatus(task);
      if (status === 'approved' || status === 'submitted') return;
      if (isOverdue(task, now)) {
        list.push({
          id: `overdue-${task.id}`,
          title: task.title,
          kind: 'overdue',
          detail: 'Overdue — submit as soon as you can',
        });
        return;
      }
      const timer = countdown(task.deadline, now);
      if (timer.ms < 48 * 3600000) {
        list.push({
          id: `due-${task.id}`,
          title: task.title,
          kind: 'due',
          detail: timer.text,
        });
      }
    });
    return list;
  }, [data, now]);

  const scrollTo = (key: string) => {
    const element = sectionRefs.current[key];
    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const waHref = whatsappLink(
    settings?.admin_whatsapp || data?.settings.admin_whatsapp || '',
    `Hi, I am ${profile?.full_name || ''} (username: ${profile?.username || ''}). I need help with: `
  );

  return (
    <div className="min-h-screen pb-28 sm:pb-16">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <BrandMark className="h-10 w-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-extrabold text-slate-900 dark:text-slate-50">
              Hi, {profile?.full_name || 'Trainee'} 👋
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {data?.settings.program_name || 'Online Internship Program'}
            </p>
          </div>
          <NotificationBell notices={notices} />
          <button
            type="button"
            onClick={() => void load()}
            className="hidden h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 sm:flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            aria-label="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <InstallPrompt />

        {!loading && data ? (
          <Card className="border-teal-200 bg-gradient-to-r from-teal-50 to-emerald-50 p-5 dark:border-teal-900/70 dark:from-teal-950/50 dark:to-emerald-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                Week {journey.week} of {PROGRAM_WEEKS} — {journey.percent}% Program Completed
              </h2>
              <span className="text-sm font-bold text-teal-700 dark:text-teal-300">
                {journey.percent}%
              </span>
            </div>
            <div
              className="mt-3 h-3 overflow-hidden rounded-full bg-white/80 dark:bg-slate-900/80"
              role="progressbar"
              aria-label="Program completed"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={journey.percent}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all"
                style={{ width: `${journey.percent}%` }}
              />
            </div>
          </Card>
        ) : null}

        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-56 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : error ? (
          <Card className="p-6">
            <div className="flex items-start gap-3 text-rose-700 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-bold">We could not load your dashboard</p>
                <p className="mt-1 text-sm">{error}</p>
                <Button className="mt-4" size="sm" onClick={() => void load()}>
                  Try again
                </Button>
              </div>
            </div>
          </Card>
        ) : data ? (
          <>
            <section ref={(el) => { sectionRefs.current.tasks = el; }} className="space-y-4">
              {buckets.current ? (
                <TaskCard
                  task={buckets.current}
                  now={now}
                  variant="current"
                  onChanged={load}
                />
              ) : (
                <Card className="p-8 text-center">
                  <p className="text-base font-bold text-slate-800 dark:text-slate-100">
                    No task assigned yet
                  </p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Your Admin Officer will post your weekly task here.
                  </p>
                </Card>
              )}

              {buckets.attention.length > 0 ? (
                <div className="space-y-3">
                  <h2 className="px-1 text-sm font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Needs your attention
                  </h2>
                  {buckets.attention.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      now={now}
                      variant="attention"
                      onChanged={load}
                    />
                  ))}
                </div>
              ) : null}

              {buckets.history.length > 0 ? (
                <div className="space-y-3">
                  <h2 className="px-1 text-sm font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    History
                  </h2>
                  {buckets.history.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      now={now}
                      variant="history"
                      onChanged={load}
                    />
                  ))}
                </div>
              ) : null}
            </section>

            <section ref={(el) => { sectionRefs.current.events = el; }}>
              <EventsSection events={data.events} now={now} onChanged={load} />
            </section>

            <section ref={(el) => { sectionRefs.current.progress = el; }} className="grid gap-6 lg:grid-cols-2">
              <ProgressSection progress={data.progress} />
              <LeaderboardSection rows={data.leaderboard} />
            </section>

            <Card className="p-5">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                Need help?
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Message your Admin Officer on WhatsApp — your name and username are filled in for
                you.
              </p>
              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-6 text-base font-bold text-white hover:bg-emerald-700 sm:w-auto"
              >
                <MessageCircle className="h-5 w-5" />
                Contact Admin Officer on WhatsApp
              </a>
            </Card>
          </>
        ) : null}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur-md sm:hidden dark:border-slate-800 dark:bg-slate-900/95">
        <div className="grid grid-cols-4 gap-1">
          {[
            { key: 'tasks', label: 'Tasks' },
            { key: 'events', label: 'Events' },
            { key: 'progress', label: 'Progress' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => scrollTo(item.key)}
              className="rounded-xl py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {item.label}
            </button>
          ))}
          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl py-2 text-center text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
          >
            WhatsApp
          </a>
        </div>
      </nav>
    </div>
  );
}
