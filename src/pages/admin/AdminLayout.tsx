import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  Presentation,
  Mic2,
  Megaphone,
  FileCheck2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings as SettingsIcon,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiGet } from '../../lib/api';
import type { AdminDashboardData } from '../../lib/types';
import { BrandMark } from '../../components/BrandMark';

const NAV = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/tasks', label: 'Tasks', icon: ClipboardList },
  { to: '/admin/events', label: 'Events', icon: CalendarDays },
  { to: '/admin/sessions', label: 'Sessions', icon: Presentation },
  { to: '/admin/speeches', label: 'Speeches / Public Speaking', icon: Mic2 },
  { to: '/admin/announcements', label: 'Announcements', icon: Megaphone },
  { to: '/admin/review', label: 'Review', icon: FileCheck2, badge: true },
  { to: '/admin/trainees', label: 'Trainee Management', icon: Users },
  { to: '/admin/progress', label: 'Progress & reports', icon: BarChart3 },
  { to: '/admin/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/admin/activity', label: 'Activity log', icon: History },
  { to: '/admin/settings', label: 'Settings', icon: SettingsIcon },
];

export default function AdminLayout() {
  const { logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (location.pathname !== '/admin' && !location.pathname.startsWith('/admin/review')) return;
    let active = true;
    apiGet<Pick<AdminDashboardData['counts'], 'pending_reviews'>>('/api/dashboard?part=pending-count')
      .then((data) => {
        if (active) setPending(data.pending_reviews);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname]);

  const navList = (
    <nav className="space-y-2 p-3">
      {NAV.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                isActive
                  ? 'bg-teal-600 text-white hover:bg-teal-700'
                  : 'bg-white/60 text-slate-600 hover:bg-white dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.badge && pending > 0 ? (
              <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-extrabold text-slate-950">
                {pending}
              </span>
            ) : null}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex lg:h-dvh lg:overflow-hidden">
      <aside className="sticky top-0 hidden h-dvh min-h-0 w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-slate-100/90 lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-4 dark:border-slate-800">
          <BrandMark className="h-10 w-10" />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-50">
              Admin Officer
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Internship workspace
            </p>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">{navList}</div>
        <div className="mt-auto shrink-0 border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-3 rounded-full bg-white/60 px-3.5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-white dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-5 w-5" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1 lg:h-dvh lg:overflow-y-auto">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/90">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <p className="flex-1 truncate text-sm font-extrabold">Admin Officer</p>
          <Link
            to="/admin/review"
            className="rounded-xl bg-teal-600 px-3 py-2 text-xs font-bold text-white"
          >
            Review{pending > 0 ? ` (${pending})` : ''}
          </Link>
        </header>

        {menuOpen ? (
          <div
            className="fixed inset-0 z-50 flex bg-slate-950/60 lg:hidden"
            onClick={() => setMenuOpen(false)}
          >
            <div
              className="flex h-full min-h-0 w-72 max-w-[85vw] flex-col bg-slate-100 dark:bg-slate-900"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <BrandMark className="h-9 w-9 shrink-0" />
                  <p className="text-sm font-extrabold">Admin Officer</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg p-2 text-slate-500"
                  aria-label="Close menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">{navList}</div>
              <div className="shrink-0 border-t border-slate-200 p-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="flex w-full items-center gap-3 rounded-full bg-white/60 px-3.5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-white dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-5 w-5" />
                  Sign out
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
