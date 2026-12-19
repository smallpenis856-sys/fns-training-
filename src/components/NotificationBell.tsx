import { useEffect, useRef, useState } from 'react';
import { Bell, Clock, AlertTriangle, MessageCircle } from 'lucide-react';

export interface Notice {
  id: string;
  title: string;
  kind: 'due' | 'overdue' | 'feedback';
  detail: string;
  targetType: 'task' | 'event';
  targetId: number;
  notificationId: string;
  onClick?: () => void;
}

export function NotificationBell({ notices }: { notices: Notice[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const overdue = notices.filter((n) => n.kind === 'overdue').length;
  const due = notices.filter((n) => n.kind === 'due').length;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-800 transition hover:bg-gray-200 active:scale-95 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        aria-label="Notifications"
        aria-haspopup="true"
        aria-expanded={open}
      >
        <Bell className="h-5 w-5 fill-current" strokeWidth={1.8} />
        {notices.length > 0 ? (
          <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full border-2 border-gray-100 bg-rose-500 dark:border-slate-800" aria-label={`${notices.length} unread notifications`} />
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50">Notifications</p>
            <div className="ml-auto flex gap-1.5">
              {due > 0 ? (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  {due} due soon
                </span>
              ) : null}
              {overdue > 0 ? (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">
                  {overdue} overdue
                </span>
              ) : null}
            </div>
          </div>
          {notices.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Nothing due right now. Great job!
            </p>
          ) : (
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {notices.map((notice) => (
                <li key={notice.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      notice.onClick?.();
                    }}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {notice.kind === 'feedback' ? (
                      <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                    ) : notice.kind === 'overdue' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    ) : (
                      <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {notice.title}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {notice.detail}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
