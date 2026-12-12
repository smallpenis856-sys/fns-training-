import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  LogOut,
  Menu,
  X,
  ClipboardList,
  CalendarDays,
  BarChart3,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiGet } from '../lib/api';
import { useNow } from '../lib/useNow';
import { bucketTasks, isOverdue, taskStatus } from '../lib/taskStatus';
import { countdown, whatsappLink } from '../lib/format';
import type { TraineeDashboardData } from '../lib/types';
import { Button, Card, Modal, Skeleton } from '../components/ui';
import { BrandMark } from '../components/BrandMark';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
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

function ProfileAvatar({ name }: { name: string }) {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#25D366] p-[2px]">
      <span className="flex h-full w-full items-center justify-center rounded-full bg-white p-[2px]">
        <span className="flex h-full w-full items-center justify-center rounded-full bg-sky-700 text-sm font-extrabold text-white">
          {initials(name || 'Trainee')}
        </span>
      </span>
    </span>
  );
}

export default function TraineeDashboard() {
  const { profile, settings, logout } = useAuth();
  const [data, setData] = useState<TraineeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [studentNavOpen, setStudentNavOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('tasks');
  const [accountPanel, setAccountPanel] = useState<'profile' | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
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

  const accountActions = (
    <div className="relative border-t border-slate-200 pt-3 dark:border-slate-800">
      {accountMenuOpen ? (
        <div className="absolute bottom-full left-0 z-50 mb-2 w-full rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <button type="button" onClick={() => { setAccountMenuOpen(false); setStudentNavOpen(false); setAccountPanel('profile'); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><BadgeCheck className="h-5 w-5 shrink-0" />Profile Settings</button>
          <button type="button" onClick={() => { setAccountMenuOpen(false); setStudentNavOpen(false); void logout(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><LogOut className="h-5 w-5 shrink-0" />Sign Out</button>
        </div>
      ) : null}
      <button type="button" aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen((open) => !open)} className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 p-3 text-left hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700 dark:hover:bg-slate-800">
        <ProfileAvatar name={profile?.full_name || 'Trainee'} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-slate-900 dark:text-slate-50">{profile?.full_name || 'Trainee'}</span>
          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{profile?.roll_number ? `Student ID: ${profile.roll_number}` : 'Student ID: Not assigned'}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${accountMenuOpen ? 'rotate-180' : ''}`} />
      </button>
    </div>
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="relative mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <button type="button" onClick={() => setStudentNavOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200" aria-label="Open student navigation"><Menu className="h-5 w-5" /></button>
          <BrandMark className="absolute left-1/2 h-10 w-10 -translate-x-1/2" />
          <div className="ml-auto"><NotificationBell notices={notices} /></div>

        </div>
      </header>

      <div className="lg:flex">
        <aside className="sticky top-[65px] hidden h-[calc(100dvh-65px)] w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-slate-900/80 lg:flex">
          <p className="px-3 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Student Portal</p>
          <nav className="space-y-1" aria-label="Student sections">
            {studentNavItems.map(({ key, label, Icon }) => <button key={key} type="button" onClick={() => scrollTo(key)} className={`flex w-full items-center gap-3 rounded-full px-3.5 py-3 text-left text-sm font-semibold transition-colors ${activeSection === key ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'}`}><Icon className="h-5 w-5 shrink-0" /><span>{label}</span></button>)}
          </nav>
          <div className="mt-auto">
            <a href={waHref} target="_blank" rel="noreferrer" className="mb-2 flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"><WhatsAppIcon className="h-9 w-9" /><span><span className="block">WhatsApp Help</span><span className="block text-xs font-medium text-slate-500 dark:text-slate-400">Contact Support</span></span></a>
            {accountActions}
          </div>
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

          </>
        ) : null}
        </main>
      </div>

      {studentNavOpen ? (
        <div className="fixed inset-0 z-50 flex bg-slate-950/60 lg:hidden" onClick={() => setStudentNavOpen(false)}>
          <div className="flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto bg-slate-100 p-3 dark:bg-slate-900" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 px-2 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2"><BrandMark className="h-9 w-9"/><span className="text-sm font-extrabold">Student Portal</span></div>
              <button type="button" onClick={() => setStudentNavOpen(false)} aria-label="Close navigation" className="rounded-lg p-2 text-slate-500"><X className="h-5 w-5"/></button>
            </div>
            <nav className="mt-3 space-y-1" aria-label="Student sections">
              {studentNavItems.map(({ key, label, Icon }) => <button key={key} type="button" onClick={() => scrollTo(key)} className={`flex w-full items-center gap-3 rounded-full px-3.5 py-3 text-left text-sm font-semibold ${activeSection === key ? 'bg-teal-600 text-white' : 'text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800'}`}><Icon className="h-5 w-5"/><span>{label}</span></button>)}
            </nav>
            <div className="mt-auto">
              <a href={waHref} target="_blank" rel="noreferrer" onClick={() => setStudentNavOpen(false)} className="mb-2 flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-semibold text-emerald-800 dark:text-emerald-300"><WhatsAppIcon className="h-9 w-9"/><span><span className="block">WhatsApp Help</span><span className="block text-xs font-medium text-slate-500 dark:text-slate-400">Contact Support</span></span></a>
              {accountActions}
            </div>
          </div>
        </div>
      ) : null}

      <Modal
        open={accountPanel === 'profile'}
        onClose={() => setAccountPanel(null)}
        title="Profile Settings"
      >
        <div className="mb-5 flex items-center gap-3">
          <ProfileAvatar name={profile?.full_name || 'Trainee'} />
          <div className="min-w-0">
            <p className="truncate font-bold text-slate-900 dark:text-slate-50">{profile?.full_name || 'Trainee'}</p>
            <p className="truncate text-sm text-slate-500 dark:text-slate-400">@{profile?.username}</p>
          </div>
        </div>
        <section className="mb-5">
          <h3 className="mb-3 text-sm font-extrabold text-slate-900 dark:text-slate-50">Academic Details</h3>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Roll Number</dt><dd className="mt-1 font-semibold text-slate-900 dark:text-slate-50">{profile?.roll_number || 'Not provided'}</dd></div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Batch / Section</dt><dd className="mt-1 font-semibold text-slate-900 dark:text-slate-50">{profile?.batch || 'Not provided'}</dd></div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Registered Email</dt><dd className="mt-1 break-all font-semibold text-slate-900 dark:text-slate-50">{profile?.real_email || 'Not provided'}</dd></div>
          </dl>
        </section>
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
        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">Need to update your account details or password? Contact your Admin Officer and they can help.</p>
          <a href={waHref} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-bold text-white hover:bg-teal-700"><WhatsAppIcon className="h-5 w-5" />Contact Admin Officer</a>
        </div>
      </Modal>


    </div>
  );
}
