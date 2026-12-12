import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CircleHelp,
  LogOut,
  MessageCircle,
  Menu,
  X,
  ClipboardList,
  CalendarDays,
  BarChart3,
  Settings2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiGet } from '../lib/api';
import { useNow } from '../lib/useNow';
import { bucketTasks, isOverdue, taskStatus } from '../lib/taskStatus';
import { countdown, whatsappLink } from '../lib/format';
import type { TraineeDashboardData } from '../lib/types';
import { Button, Card, Modal, Skeleton } from '../components/ui';
import { BrandMark } from '../components/BrandMark';
import { InstallPrompt } from '../components/InstallPrompt';
import { NotificationBell } from '../components/NotificationBell';
import type { Notice } from '../components/NotificationBell';
import { TaskCard } from '../components/trainee/TaskCard';
import { EventsSection } from '../components/trainee/EventsSection';
import { ProgressSection } from '../components/trainee/ProgressSection';
import { LeaderboardSection } from '../components/trainee/LeaderboardSection';

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

export default function TraineeDashboard() {
  const { profile, settings, logout } = useAuth();
  const [data, setData] = useState<TraineeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [studentNavOpen, setStudentNavOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('tasks');
  const [accountPanel, setAccountPanel] = useState<'profile' | 'settings' | null>(null);
  const now = useNow(30000);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!accountOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) {
        setAccountOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountOpen]);

  const buckets = useMemo(
    () => (data ? bucketTasks(data.tasks, now) : { current: null, attention: [], history: [] }),
    [data, now]
  );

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
    setActiveSection(key);
    setStudentNavOpen(false);
  };
  const studentNavItems = [
    { key: 'tasks', label: 'Tasks', Icon: ClipboardList },
    { key: 'events', label: 'Events', Icon: CalendarDays },
    { key: 'progress', label: 'Progress & leaderboard', Icon: BarChart3 },
  ];

  const waHref = whatsappLink(
    settings?.admin_whatsapp || data?.settings.admin_whatsapp || '',
    `Hi, I am ${profile?.full_name || ''} (username: ${profile?.username || ''}). I need help with: `
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <button type="button" onClick={() => setStudentNavOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200" aria-label="Open student navigation"><Menu className="h-5 w-5" /></button>
          <BrandMark className="h-10 w-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-extrabold text-slate-900 dark:text-slate-50">
              Student Portal
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {data?.settings.program_name || 'E Training Program'}
            </p>
          </div>
          <NotificationBell notices={notices} />
          <div className="relative" ref={accountMenuRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((open) => !open)}
              className="rounded-full p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
              aria-label="Open account menu"
              aria-expanded={accountOpen}
              aria-controls="trainee-account-menu"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-tr from-rose-400 via-violet-500 to-amber-300 p-[2px]">
                <span className="flex h-full w-full items-center justify-center rounded-full bg-sky-700 text-xs font-extrabold text-white">
                  {initials(profile?.full_name || 'Trainee')}
                </span>
              </span>
            </button>
            {accountOpen ? (
              <div
                id="trainee-account-menu"
                className="absolute right-0 top-full z-50 mt-3 w-[min(24rem,calc(100vw-2rem))] rounded-3xl border border-slate-200 bg-white p-2 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="mb-2 flex items-center gap-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-rose-400 via-violet-500 to-amber-300 p-[2px]">
                    <span className="flex h-full w-full items-center justify-center rounded-full bg-sky-700 text-sm font-extrabold text-white">
                      {initials(profile?.full_name || 'Trainee')}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-slate-500 dark:text-slate-400">
                      {profile?.real_email || `@${profile?.username || ''}`}
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    setAccountPanel('profile');
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl bg-slate-100 px-3 py-3 text-left text-sm font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-50"
                >
                  <BadgeCheck className="h-5 w-5 shrink-0" />
                  Profile
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    setAccountPanel('settings');
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Settings2 className="h-5 w-5 shrink-0" />
                  Settings
                </button>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setAccountOpen(false)}
                  className="flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <CircleHelp className="h-5 w-5 shrink-0" />
                  Help center
                </a>
                <div className="my-2 border-t border-slate-200 dark:border-slate-700" />
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    void logout();
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-5 w-5 shrink-0" />
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="lg:flex">
        <aside className="sticky top-[65px] hidden h-[calc(100dvh-65px)] w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-slate-900/80 lg:flex">
          <p className="px-3 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Student Portal</p>
          <nav className="space-y-1" aria-label="Student sections">
            {studentNavItems.map(({ key, label, Icon }) => <button key={key} type="button" onClick={() => scrollTo(key)} className={`flex w-full items-center gap-3 rounded-full px-3.5 py-3 text-left text-sm font-semibold transition-colors ${activeSection === key ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'}`}><Icon className="h-5 w-5 shrink-0" /><span>{label}</span></button>)}
          </nav>
          <a href={waHref} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-3 rounded-full px-3.5 py-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"><MessageCircle className="h-5 w-5" />WhatsApp help</a>
        </aside>
        <main className="mx-auto w-full max-w-5xl min-w-0 flex-1 space-y-6 px-4 py-6 sm:px-6">
        <InstallPrompt />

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
              <EventsSection events={data.events} now={now} />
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
      </div>

      {studentNavOpen ? <div className="fixed inset-0 z-50 flex bg-slate-950/60 lg:hidden" onClick={() => setStudentNavOpen(false)}><div className="flex h-full w-72 max-w-[85vw] flex-col bg-slate-100 p-3 dark:bg-slate-900" onClick={(event) => event.stopPropagation()}><div className="flex items-center justify-between border-b border-slate-200 px-2 pb-3 dark:border-slate-800"><div className="flex items-center gap-2"><BrandMark className="h-9 w-9"/><span className="text-sm font-extrabold">Student Portal</span></div><button type="button" onClick={() => setStudentNavOpen(false)} aria-label="Close navigation" className="rounded-lg p-2 text-slate-500"><X className="h-5 w-5"/></button></div><nav className="mt-3 space-y-1" aria-label="Student sections">{studentNavItems.map(({ key, label, Icon }) => <button key={key} type="button" onClick={() => scrollTo(key)} className={`flex w-full items-center gap-3 rounded-full px-3.5 py-3 text-left text-sm font-semibold ${activeSection === key ? 'bg-teal-600 text-white' : 'text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800'}`}><Icon className="h-5 w-5"/><span>{label}</span></button>)}<a href={waHref} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-full px-3.5 py-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><MessageCircle className="h-5 w-5"/>WhatsApp help</a></nav></div></div> : null}

      <Modal
        open={accountPanel === 'profile'}
        onClose={() => setAccountPanel(null)}
        title="Profile"
      >
        <dl className="space-y-4">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Username</dt>
            <dd className="mt-1 font-semibold text-slate-900 dark:text-slate-50">@{profile?.username}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Email</dt>
            <dd className="mt-1 break-all font-semibold text-slate-900 dark:text-slate-50">{profile?.real_email || 'Not added'}</dd>
          </div>
        </dl>
      </Modal>

      <Modal
        open={accountPanel === 'settings'}
        onClose={() => setAccountPanel(null)}
        title="Settings"
      >
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Need to update your account details or password? Contact your Admin Officer and they can help.
        </p>
        <a
          href={waHref}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-bold text-white hover:bg-teal-700"
        >
          Contact Admin Officer
        </a>
      </Modal>
    </div>
  );
}
