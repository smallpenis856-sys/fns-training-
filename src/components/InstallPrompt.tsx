import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from './ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function InstallPrompt() {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem('internship.install-dismissed') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (dismissed) return null;

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);
  if (isStandalone) return null;

  const close = () => {
    setDismissed(true);
    try {
      localStorage.setItem('internship.install-dismissed', '1');
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="rounded-2xl border border-teal-200 bg-teal-50/80 p-4 dark:border-teal-900/60 dark:bg-teal-950/40">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white">
          <Download className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Install the app
          </p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Add it to your home screen so your tasks are always one tap away.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {event ? (
              <Button
                size="sm"
                onClick={async () => {
                  await event.prompt();
                  setEvent(null);
                }}
              >
                Add to Home Screen
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => setShowHelp((v) => !v)}>
                How to install
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={close}>
              Not now
            </Button>
          </div>
          {showHelp ? (
            <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-300">
              <li>
                <strong>Android / Chrome:</strong> tap the ⋮ menu, then “Add to Home screen”.
              </li>
              <li>
                <strong>iPhone / Safari:</strong> tap the Share button, then “Add to Home Screen”.
              </li>
            </ol>
          ) : null}
        </div>
        <button
          type="button"
          onClick={close}
          className="rounded-lg p-1 text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800"
          aria-label="Dismiss install banner"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
