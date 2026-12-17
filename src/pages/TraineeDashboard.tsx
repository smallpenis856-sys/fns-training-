import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, LogOut, Menu, X, ClipboardList, CalendarDays, BarChart3, ChevronDown, Video, Mic } from 'lucide-react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { apiGet, apiSend } from '../lib/api';
import { useScrollLock } from '../lib/useScrollLock';
import { useNow } from '../lib/useNow';
import { isOverdue, taskStatus } from '../lib/taskStatus';
import { countdown, whatsappLink } from '../lib/format';
import type { TraineeDashboardData } from '../lib/types';
import { Modal } from '../components/ui';
import { BrandMark } from '../components/BrandMark';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { NotificationBell } from '../components/NotificationBell';
import type { Notice } from '../components/NotificationBell';

export interface TraineeOutletContext {
  data: TraineeDashboardData | null;
  loading: boolean;
  error: string;
  load: () => Promise<void>;
  now: number;
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
}

function ProfileAvatar({ name }: { name: string }) {
  return (
    <span
      className="flex h-11 w-11 aspect-square shrink-0 items-center justify-center rounded-full p-[3px]"
      style={{
        background: 'conic-gradient(from 180deg, #0B4A25 0deg, #146C38 90deg, #22C55E 180deg, #4ADE80 240deg, #16A34A 300deg, #0B4A25 360deg)',
      }}
      aria-hidden="true"
    >
      <span className="flex h-full w-full aspect-square items-center justify-center rounded-full border border-white bg-emerald-950 text-sm font-extrabold text-white">
        {initials(name || 'Trainee')}
      </span>
    </span>
  );
}

const navItems = [
  { path: '/trainee/tasks', label: 'Tasks', Icon: ClipboardList },
  { path: '/trainee/events', label: 'Events', Icon: CalendarDays },
  { path: '/trainee/sessions', label: 'Sessions', Icon: Video },
  { path: '/trainee/speeches', label: 'Debate', Icon: Mic },
  { path: '/trainee/progress', label: 'Progress & leaderboard', Icon: BarChart3 },
];

export default function TraineeDashboard() {
  const { profile, settings, logout } = useAuth();
  const [data, setData] = useState<TraineeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [studentNavOpen, setStudentNavOpen] = useState(false);
  const [accountPanel, setAccountPanel] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const dashboardRequest = useRef<Promise<void> | null>(null);
  const refreshQueued = useRef(false);
  const lastFocusRefresh = useRef(0);
  const now = useNow(30000);
  const location = useLocation();
  const navigate = useNavigate();

  const load = useCallback(() => {
    if (dashboardRequest.current) {
      refreshQueued.current = true;
      return dashboardRequest.current;
    }
    const request = (async () => {
      try {
        setError('');
        setData(await apiGet<TraineeDashboardData>('/api/dashboard'));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load your dashboard.');
      } finally {
        setLoading(false);
        dashboardRequest.current = null;
        if (refreshQueued.current) {
          refreshQueued.current = false;
          void load();
        }
      }
    })();
    dashboardRequest.current = request;
    return request;
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const refreshOnFocus = () => {
      const now = Date.now();
      if (document.hidden || now - lastFocusRefresh.current < 15_000) return;
      lastFocusRefresh.current = now;
      void load();
    };
    const refreshIfVisible = () => {
      if (!document.hidden) void load();
    };
    window.addEventListener('focus', refreshOnFocus);
    const timer = window.setInterval(refreshIfVisible, 120_000);
    return () => { window.removeEventListener('focus', refreshOnFocus); window.clearInterval(timer); };
  }, [load]);
  useScrollLock(studentNavOpen);

  const notices: Notice[] = useMemo(() => {
    if (!data) return [];
    const readIds = new Set(data.notification_reads || []);
    const list: Notice[] = [];
    data.tasks.forEach((task) => {
      const status = taskStatus(task);
      if (status === 'approved' || status === 'submitted') return;
      if (typeof task.deadline !== 'string' || !task.deadline.trim() || !Number.isFinite(new Date(task.deadline).getTime())) return;
      const notificationId = `task:${task.id}`;
      if (readIds.has(notificationId)) return;
      if (isOverdue(task, now)) {
        list.push({ id: notificationId, notificationId, targetType: 'task', targetId: task.id, title: task.title, kind: 'overdue', detail: 'Overdue — submit as soon as you can' });
        return;
      }
      const timer = countdown(task.deadline, now);
      if (timer.ms < 48 * 3600000) list.push({ id: notificationId, notificationId, targetType: 'task', targetId: task.id, title: task.title, kind: 'due', detail: timer.text });
    });
    data.events.forEach((event) => {
      if (event.type === 'announcement' || typeof event.starts_at !== 'string' || !event.starts_at.trim()) return;
      const startsAt = new Date(event.starts_at).getTime();
      const notificationId = `event:${event.id}`;
      if (!Number.isFinite(startsAt) || startsAt <= now || startsAt > now + 48 * 3600000 || readIds.has(notificationId)) return;
      list.push({ id: notificationId, notificationId, targetType: 'event', targetId: event.id, title: event.title, kind: 'due', detail: `Upcoming · ${new Date(event.starts_at).toLocaleString()}` });
    });
    return list;
  }, [data, now]);

  const waHref = whatsappLink(settings?.admin_whatsapp || data?.settings.admin_whatsapp || '', `Hi, I am ${profile?.full_name || ''} (username: ${profile?.username || ''}). I need help with: `);
  const go = (path: string) => { navigate(path); setStudentNavOpen(false); setAccountMenuOpen(false); };
  const openNotice = async (notice: Notice) => {
    try {
      await apiSend('/api/dashboard?part=notification-read', 'POST', { notificationId: notice.notificationId });
      setData((current) => current ? { ...current, notification_reads: [...new Set([...(current.notification_reads || []), notice.notificationId])] } : current);
    } catch { /* Navigation remains useful if marking read is temporarily unavailable. */ }
    if (notice.targetType === 'task') {
      navigate('/trainee/tasks', { state: { targetType: 'task', targetId: notice.targetId } });
    } else {
      const event = data?.events.find((item) => item.id === notice.targetId);
      const filter = event && new Date(event.starts_at).getTime() < now ? 'past' : 'upcoming';
      const isSpeech = event?.type === 'public_speaking_talk';
      const isSession = event && ['learning_session', 'workshop_other'].includes(event.type);
      navigate(isSpeech ? '/trainee/speeches' : isSession ? '/trainee/sessions' : '/trainee/events', { state: { targetType: 'event', targetId: notice.targetId, filter } });
    }
  };
  const accountActions = <div className="relative border-t border-slate-200 pt-3 dark:border-slate-800">
    {accountMenuOpen ? <div className="absolute bottom-full left-0 z-50 mb-2 w-full rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
      <button type="button" onClick={() => { setAccountMenuOpen(false); setStudentNavOpen(false); setAccountPanel(true); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><BadgeCheck className="h-5 w-5 shrink-0" />Profile Details</button>
      <button type="button" onClick={() => { setAccountMenuOpen(false); setStudentNavOpen(false); void logout(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><LogOut className="h-5 w-5 shrink-0" />Sign Out</button>
    </div> : null}
    <button type="button" aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen((open) => !open)} className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 p-3 text-left hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700 dark:hover:bg-slate-800">
      <ProfileAvatar name={profile?.full_name || 'Trainee'} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900 dark:text-slate-50">{profile?.full_name || 'Trainee'}</span><span className="block truncate text-xs text-slate-500 dark:text-slate-400">{profile?.roll_number ? `Student ID: ${profile.roll_number}` : 'Student ID: Not assigned'}</span></span><ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${accountMenuOpen ? 'rotate-180' : ''}`} />
    </button>
  </div>;

  const context: TraineeOutletContext = { data, loading, error, load, now };
  return <div className="min-h-screen">
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90"><div className="relative mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
      <button type="button" onClick={() => setStudentNavOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-800 transition hover:bg-gray-200 active:scale-95 lg:hidden dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700" aria-label="Open student navigation"><Menu className="h-5 w-5" strokeWidth={2.25} /></button>
      <BrandMark className="absolute left-1/2 h-10 w-10 -translate-x-1/2" /><div className="ml-auto"><NotificationBell notices={notices.map((notice) => ({ ...notice, onClick: () => void openNotice(notice) }))} /></div>
    </div></header>
    <div className="lg:flex">
      <aside className="sticky top-[65px] hidden h-[calc(100dvh-65px)] w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-slate-900/80 lg:flex">
        <p className="px-3 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Student Portal</p>
        <nav className="space-y-1" aria-label="Student sections">{navItems.map(({ path, label, Icon }) => <button key={path} type="button" onClick={() => go(path)} className={`flex w-full items-center gap-3 rounded-full px-3.5 py-3 text-left text-sm font-semibold transition-colors ${location.pathname === path ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'}`}><Icon className="h-5 w-5 shrink-0" /><span>{label}</span></button>)}</nav>
        <div className="mt-auto"><a href={waHref} target="_blank" rel="noreferrer" className="mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"><WhatsAppIcon className="h-7 w-7" /><span><span className="block">WhatsApp Help</span><span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">Contact Support</span></span></a>{accountActions}</div>
      </aside>
      <main className="mx-auto w-full max-w-5xl min-w-0 flex-1 space-y-6 px-4 py-6 sm:px-6"><Outlet context={context} /></main>
    </div>
    {studentNavOpen ? <div className="fixed inset-0 z-50 flex bg-slate-950/60 lg:hidden" onClick={() => setStudentNavOpen(false)}>
      <div className="flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto bg-slate-100 p-3 dark:bg-slate-900" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-2 pb-3 dark:border-slate-800"><div className="flex items-center gap-2"><BrandMark className="h-9 w-9" /><span className="text-sm font-extrabold">Student Portal</span></div><button type="button" onClick={() => setStudentNavOpen(false)} aria-label="Close navigation" className="rounded-lg p-2 text-slate-500"><X className="h-5 w-5" /></button></div>
        <nav className="mt-3 space-y-1" aria-label="Student sections">{navItems.map(({ path, label, Icon }) => <button key={path} type="button" onClick={() => go(path)} className={`flex w-full items-center gap-3 rounded-full px-3.5 py-3 text-left text-sm font-semibold ${location.pathname === path ? 'bg-teal-600 text-white' : 'text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800'}`}><Icon className="h-5 w-5" /><span>{label}</span></button>)}</nav>
        <div className="mt-auto"><a href={waHref} target="_blank" rel="noreferrer" onClick={() => setStudentNavOpen(false)} className="mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300"><WhatsAppIcon className="h-7 w-7" /><span><span className="block">WhatsApp Help</span><span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">Contact Support</span></span></a>{accountActions}</div>
      </div>
    </div> : null}
    <Modal open={accountPanel} onClose={() => setAccountPanel(false)} title="Profile Details">
      <div className="mb-5 flex items-center gap-3"><ProfileAvatar name={profile?.full_name || 'Trainee'} /><div className="min-w-0"><p className="truncate font-bold text-slate-900 dark:text-slate-50">{profile?.full_name || 'Trainee'}</p><p className="truncate text-sm text-slate-500 dark:text-slate-400">@{profile?.username}</p></div></div>
      <section className="mb-5"><h3 className="mb-3 text-sm font-extrabold text-slate-900 dark:text-slate-50">Academic Details</h3><dl className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white px-4 dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900"><div className="py-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Roll Number</dt><dd className="mt-1 font-semibold text-slate-900 dark:text-slate-50">{profile?.roll_number || 'Not provided'}</dd></div><div className="py-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Registered Email</dt><dd className="mt-1 break-all font-semibold text-slate-900 dark:text-slate-50">{profile?.real_email || 'Not provided'}</dd></div></dl></section>
      <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700"><a href={waHref} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-bold text-white hover:bg-teal-700"><WhatsAppIcon className="h-5 w-5" />Contact Admin Officer</a></div>
    </Modal>
  </div>;
}
