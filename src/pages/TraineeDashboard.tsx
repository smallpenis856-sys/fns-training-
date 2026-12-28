import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Award, BadgeCheck, LogOut, Menu, X, ClipboardList, CalendarDays, Trophy, BookMarked, ChevronDown, Video, Mic2, Images } from 'lucide-react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { apiGet, apiSend } from '../lib/api';
import { useScrollLock } from '../lib/useScrollLock';
import { useNow } from '../lib/useNow';
import { isOverdue, taskStatus } from '../lib/taskStatus';
import { countdown, whatsappLink } from '../lib/format';
import type { TraineeDashboardData } from '../lib/types';
import { Modal } from '../components/ui';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { NotificationBell } from '../components/NotificationBell';
import type { Notice } from '../components/NotificationBell';
import traineePfp from '../assets/trainee-pfp.png';
import headerLogo from '../assets/header-logo.png';

export interface TraineeOutletContext {
  data: TraineeDashboardData | null;
  loading: boolean;
  error: string;
  load: () => Promise<void>;
  now: number;
}

function ProfileAvatar({ name }: { name: string }) {
  return <img src={traineePfp} alt={`${name || 'Trainee'} profile picture`} className="h-11 w-11 shrink-0 rounded-full object-contain" />;
}

const navItems = [
  { path: '/trainee/tasks', label: 'Tasks', Icon: ClipboardList },
  { path: '/trainee/events', label: 'Events', Icon: CalendarDays },
  { path: '/trainee/sessions', label: 'Sessions', Icon: Video },
  { path: '/trainee/debates', label: 'Debate', Icon: Mic2 },
  { path: '/trainee/gallery', label: 'Gallery', Icon: Images },
  { path: '/trainee/certificate', label: 'Certificate', Icon: Award },
  { path: '/trainee/marks', label: 'Marks', Icon: BookMarked },
  { path: '/trainee/progress', label: 'Leaderboard', Icon: Trophy },
];

export default function TraineeDashboard() {
  const { profile, settings, logout } = useAuth();
  const [data, setData] = useState<TraineeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [studentNavOpen, setStudentNavOpen] = useState(false);
  const [accountPanel, setAccountPanel] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const now = useNow(30000);
  const location = useLocation();
  const navigate = useNavigate();

  const load = useCallback(async () => {
    try {
      setError('');
      setData(await apiGet<TraineeDashboardData>('/api/dashboard'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your dashboard.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const refresh = () => { void load(); };
    window.addEventListener('event-feedback-submitted', refresh);
    return () => window.removeEventListener('event-feedback-submitted', refresh);
  }, [load]);
  useScrollLock(studentNavOpen);
  const mainRef = useRef<HTMLElement | null>(null);
  useEffect(() => { mainRef.current?.scrollTo(0, 0); }, [location.pathname]);

  const notices: Notice[] = useMemo(() => {
    if (!data) return [];
    const readIds = new Set(data.notification_reads || []);
    const list: Notice[] = [];
    data.tasks.forEach((task) => {
      const status = taskStatus(task);
      if (status === 'approved' || status === 'submitted') return;
      const notificationId = `task:${task.id}`;
      if (readIds.has(notificationId)) return;
      if (isOverdue(task, now)) {
        list.push({ id: notificationId, notificationId, targetType: 'task', targetId: task.id, title: task.title, kind: 'overdue', detail: 'Overdue — submit as soon as you can' });
        return;
      }
      const timer = countdown(task.deadline, now);
      if (timer.ms < 48 * 3600000) list.push({ id: notificationId, notificationId, targetType: 'task', targetId: task.id, title: task.title, kind: 'due', detail: timer.text });
    });
    // Admin comments on reviewed submissions stay in the bell until the
    // trainee opens them (then they are marked read, like task/event notices).
    data.tasks.forEach((task) => {
      (task.submissions || []).forEach((submission) => {
        if (submission.status !== 'approved' && submission.status !== 'rejected') return;
        const feedback = (submission.feedback || '').trim();
        if (!feedback) return;
        const notificationId = `comment:${submission.id}`;
        if (readIds.has(notificationId)) return;
        list.push({
          id: notificationId, notificationId, targetType: 'task', targetId: task.id,
          title: submission.status === 'approved' ? 'Admin comment on your submission' : 'Submission returned — admin comment',
          kind: 'feedback',
          detail: feedback.length > 110 ? `${feedback.slice(0, 110)}…` : feedback,
        });
      });
    });
    data.events.forEach((event) => {
      if (event.type === 'professional_visit' && !data.profile.is_lahore) return;
      if (event.type === 'announcement' && !event.is_pinned) return;
      const startsAt = new Date(event.starts_at).getTime();
      const notificationId = `event:${event.id}`;
      if (readIds.has(notificationId) || startsAt < now - 7 * 86400000 || startsAt > now + 48 * 3600000) return;
      list.push({ id: notificationId, notificationId, targetType: 'event', targetId: event.id, title: event.title, kind: startsAt < now ? 'overdue' : 'due', detail: startsAt < now ? 'Event has passed' : `Upcoming · ${new Date(event.starts_at).toLocaleString()}` });
    });
    (data.pending_feedback_events || []).forEach((event) => list.push({
      id: `feedback:${event.id}`, notificationId: `feedback:${event.id}`, targetType: 'event', targetId: event.id,
      title: `How was ${event.title}?`, kind: 'feedback', detail: 'Share your event feedback',
    }));
    return list;
  }, [data, now]);

  const waHref = whatsappLink(settings?.admin_whatsapp || data?.settings.admin_whatsapp || '', `Hi, I am ${profile?.full_name || ''} (username: ${profile?.username || ''}). I need help with: `);
  const go = (path: string) => { setStudentNavOpen(false); setAccountMenuOpen(false); navigate(path); };
  const openNotice = async (notice: Notice) => {
    if (notice.kind !== 'feedback' || notice.notificationId.startsWith('comment:')) {
      try {
        await apiSend('/api/dashboard?part=notification-read', 'POST', { notificationId: notice.notificationId });
        setData((current) => current ? { ...current, notification_reads: [...new Set([...(current.notification_reads || []), notice.notificationId])] } : current);
      } catch { /* Navigation remains useful if marking read is temporarily unavailable. */ }
    }
    if (notice.targetType === 'task') {
      navigate('/trainee/tasks', { state: { targetType: 'task', targetId: notice.targetId } });
    } else {
      const event = data?.events.find((item) => item.id === notice.targetId);
      if (event?.type === 'announcement' && event.is_pinned) {
        navigate('/trainee/tasks', { state: { targetType: 'event', targetId: notice.targetId } });
        return;
      }
      const filter = event && new Date(event.starts_at).getTime() < now ? 'past' : 'upcoming';
      const isDebate = event?.type === 'public_speaking_talk';
      const isSession = event && ['learning_session', 'workshop_other'].includes(event.type);
      const destination = isDebate ? '/trainee/debates' : isSession ? '/trainee/sessions' : '/trainee/events';
      navigate(destination, { state: { targetType: 'event', targetId: notice.targetId, filter, openFeedback: notice.kind === 'feedback' } });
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
  return <div className="trainee-shell flex flex-col overflow-hidden">
    <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90"><div className="relative mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
      <button type="button" onClick={() => setStudentNavOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-800 transition hover:bg-gray-200 active:scale-95 lg:hidden dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700" aria-label="Open student navigation"><Menu className="h-5 w-5" strokeWidth={2.25} /></button>
      <img src={headerLogo} alt="Training Program" className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 object-contain" /><div className="ml-auto"><NotificationBell notices={notices.map((notice) => ({ ...notice, onClick: () => void openNotice(notice) }))} /></div>
    </div></header>
    <div className="flex min-h-0 flex-1">
      <aside className="hidden min-h-0 w-64 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-slate-900/80 lg:flex">
        <p className="px-3 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Student Portal</p>
        <nav className="space-y-1" aria-label="Student sections">{navItems.map(({ path, label, Icon }) => <button key={path} type="button" onClick={() => go(path)} className={`flex w-full items-center gap-3 rounded-full px-3.5 py-3 text-left text-sm font-semibold transition-colors ${location.pathname === path ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'}`}><Icon className="h-5 w-5 shrink-0" /><span>{label}</span></button>)}</nav>
        <div className="mt-auto"><a href={waHref} target="_blank" rel="noreferrer" className="mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"><WhatsAppIcon className="h-7 w-7" /><span><span className="block">WhatsApp Help</span><span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">Contact Support</span></span></a>{accountActions}</div>
      </aside>
      <main ref={mainRef} className="mx-auto min-h-0 w-full max-w-5xl min-w-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 pb-6 pt-6 sm:px-6"><Outlet context={context} /></main>
    </div>
    {studentNavOpen ? <div className="fixed inset-0 z-50 flex bg-slate-950/60 lg:hidden" onClick={() => setStudentNavOpen(false)}>
      <div className="flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto bg-slate-100 p-3 dark:bg-slate-900" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-4 dark:border-slate-800"><span className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">Student Portal</span><button type="button" onClick={() => setStudentNavOpen(false)} aria-label="Close navigation" className="rounded-lg p-2 text-slate-500"><X className="h-5 w-5" /></button></div>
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
