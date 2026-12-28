// All dates and times are shown in Asia/Karachi, everywhere in the app.
const TZ = 'Asia/Karachi';

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

export function formatEventDate(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function getGoogleMapsUrl(location: string): string {
  const value = location.trim();
  if (/^https?:\/\//i.test(value)) return value;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(value)}`;
}

export function formatEventTime(iso?: string | null): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

/** YYYY-MM-DD in Asia/Karachi (for date inputs). */
export function pktDateInput(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

/** Value for <input type="datetime-local"> in Asia/Karachi. */
export function pktDateTimeInput(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** Convert a datetime-local value (typed in Karachi time) to an ISO string. */
export function pktInputToIso(value: string): string {
  return new Date(`${value}:00+05:00`).toISOString();
}

export function formatBytes(bytes?: number | null): string {
  const n = Number(bytes || 0);
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  const value = n / 1024 ** i;
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export interface Countdown {
  overdue: boolean;
  text: string;
  ms: number;
  urgent: boolean;
}

export function countdown(deadlineIso: string, now: number): Countdown {
  const deadline = new Date(deadlineIso);
  const ms = deadline.getTime() - now;
  const dayKey = (date: Date) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day));
  };
  const daysRemaining = Math.max(0, Math.round((dayKey(deadline) - dayKey(new Date(now))) / 86400000));
  const overdue = ms < 0;
  const text = overdue ? 'Overdue' : daysRemaining === 0 ? 'Due today' : `${daysRemaining} day${daysRemaining === 1 ? '' : 's'} left`;
  return { overdue, text, ms, urgent: ms >= 0 && ms < 48 * 3600000 };
}

export function eventTypeLabel(type: string): string {
  switch (type) {
    case 'learning_session':
      return 'Learning Session';
    case 'public_speaking_talk':
      return 'Debate Session';
    case 'professional_visit':
      return 'Professional Visit';
    case 'workshop_other':
      return 'Workshop / Other Session';
    case 'announcement':
      return 'Announcement';
    default:
      return type;
  }
}

export function eventTypeEmoji(type: string): string {
  switch (type) {
    case 'learning_session':
      return '🎓';
    case 'public_speaking_talk':
      return '🎤';
    case 'professional_visit':
      return '🏢';
    case 'workshop_other':
      return '🧑‍🏫';
    default:
      return '📣';
  }
}

export function activityLabel(action: string): string {
  const map: Record<string, string> = {
    login: 'Signed in',
    logout: 'Signed out',
    lockout: 'Sign-in locked',
    submission: 'Submission',
    submission_approved: 'Approved',
    submission_rejected: 'Rejected',
    submission_feedback: 'Comment added',
    submission_deleted: 'Submission deleted',
    file_download: 'File opened',
    task_created: 'Task created',
    task_deleted: 'Task deleted',
    deadline_changed: 'Deadline changed',
    trainee_created: 'Trainee created',
    trainee_updated: 'Trainee updated',
    trainee_deleted: 'Trainee deleted',
    bulk_create: 'Bulk create',
    password_shown: 'Password shown',
    event_created: 'Event created',
    event_deleted: 'Event deleted',
    attendance_saved: 'Attendance saved',
    settings_updated: 'Settings updated',
    storage_cleanup: 'Storage cleanup',
    drive_export: 'Drive export',
    reset: 'Batch reset',
  };
  return map[action] || action;
}

export function whatsappLink(number: string, text: string): string {
  const digits = String(number || '').replace(/[^\d]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function isImage(mime?: string | null, name?: string): boolean {
  if (mime?.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name || '');
}

export function isVideo(mime?: string | null, name?: string): boolean {
  if (mime?.startsWith('video/')) return true;
  return /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(name || '');
}

export function isPdf(mime?: string | null, name?: string): boolean {
  if (mime === 'application/pdf') return true;
  return /\.pdf$/i.test(name || '');
}

export function isAudio(mime?: string | null, name?: string): boolean {
  if (mime?.startsWith('audio/')) return true;
  return /\.(mp3|wav|m4a|ogg|aac)$/i.test(name || '');
}
