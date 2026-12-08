// Shared helpers for the internship PWA server code.
// Everything here is timezone-aware: the whole program runs on Asia/Karachi time.

export const TZ = 'Asia/Karachi';
export const PKT_OFFSET = '+05:00';
export const AUTH_DOMAIN = 'internship.local'; // usernames map to username@internship.local
export const BUCKET_TASKS = 'task-files';
export const BUCKET_SUBMISSIONS = 'submission-files';

// Files above this size (or any video) are routed to Google Drive.
export const LARGE_FILE_BYTES = 25 * 1024 * 1024;
// Supabase free tier hard limit per object.
export const MAX_SUPABASE_BYTES = 50 * 1024 * 1024;

export function applyCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

export function handleOptions(req, res) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function normalizeUsername(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

export function isValidUsername(value) {
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value);
}

export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || '').trim());
}

export function authEmailFor(username) {
  return `${username}@${AUTH_DOMAIN}`;
}

export function nowIso() {
  return new Date().toISOString();
}

/** YYYY-MM-DD in Asia/Karachi */
export function pktDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Deadline is always 11:59 PM Asia/Karachi on the chosen date. */
export function deadlineFromDate(dateStr) {
  return new Date(`${dateStr}T23:59:00${PKT_OFFSET}`).toISOString();
}

/** A specific hour (0-23) on a PKT calendar date. */
export function pktAt(dateStr, hour) {
  const hh = String(hour).padStart(2, '0');
  return new Date(`${dateStr}T${hh}:00:00${PKT_OFFSET}`);
}

/** Add whole days to a YYYY-MM-DD calendar string. */
export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function pktHour(date = new Date()) {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(date)
  );
}

export function formatPkt(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

export function formatPktDate(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

const PASSWORD_CHARS = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 8-character simple password (no ambiguous characters). */
export function randomPassword(length = 8) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += PASSWORD_CHARS[Math.floor(Math.random() * PASSWORD_CHARS.length)];
  }
  return out;
}

export function safeFileName(name) {
  return String(name || 'file')
    .replace(/[^\w.\-() ]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120);
}

export function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export function uniq(arr) {
  return [...new Set(arr)];
}

export function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
