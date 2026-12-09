// Service worker: makes the app installable and keeps the shell available
// offline. API responses and private files are never cached.
const CACHE = 'internship-shell-v1';
const TASK_PDF_CACHE = 'internship-task-pdfs-v1';
const CORE = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE && key !== TASK_PDF_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  const port = event.ports && event.ports[0];
  const reply = (payload) => port?.postMessage(payload);
  const fileId = Number(data.fileId);
  if (!Number.isInteger(fileId) || fileId <= 0) return;

  const key = new Request(`${self.location.origin}/__offline-task-pdf/${fileId}`);
  if (data.type === 'GET_TASK_PDF_CACHE') {
    event.waitUntil(
      caches
        .open(TASK_PDF_CACHE)
        .then((cache) => cache.match(key))
        .then((response) => reply({ cached: Boolean(response) }))
        .catch(() => reply({ cached: false }))
    );
    return;
  }

  if (data.type !== 'CACHE_TASK_PDF') return;
  event.waitUntil((async () => {
    try {
      const fileName = String(data.fileName || '');
      const mimeType = String(data.mimeType || '').toLowerCase();
      const signedUrl = new URL(String(data.signedUrl || ''));
      if (!fileName.toLowerCase().endsWith('.pdf') && !mimeType.includes('pdf')) {
        reply({ cached: false, reason: 'not_pdf' });
        return;
      }
      if (!signedUrl.hostname.endsWith('.supabase.co') || !signedUrl.pathname.includes('/storage/v1/object/')) {
        reply({ cached: false, reason: 'unsupported_source' });
        return;
      }
      if (mimeType && !mimeType.includes('pdf') && mimeType !== 'application/octet-stream') {
        reply({ cached: false, reason: 'not_pdf' });
        return;
      }

      const response = await fetch(signedUrl.href, { credentials: 'omit' });
      if (!response.ok) throw new Error('Could not fetch PDF');
      const blob = await response.blob();
      if (blob.size === 0 || blob.size > 50 * 1024 * 1024) {
        reply({ cached: false, reason: 'size_limit' });
        return;
      }

      const headers = new Headers({
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline',
        'Content-Length': String(blob.size),
        'Cache-Control': 'private, max-age=2592000',
      });
      const cache = await caches.open(TASK_PDF_CACHE);
      await cache.put(key, new Response(blob, { status: 200, headers }));
      reply({ cached: true });
    } catch {
      reply({ cached: false, reason: 'cache_failed' });
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  const offlinePdfPath = '/__offline-task-pdf/';
  if (
    url.origin === self.location.origin &&
    url.pathname.startsWith(offlinePdfPath) &&
    /^\d+$/.test(url.pathname.slice(offlinePdfPath.length))
  ) {
    event.respondWith(
      caches
        .open(TASK_PDF_CACHE)
        .then((cache) => cache.match(request, { ignoreSearch: true }))
        .then((cached) => cached || new Response('This PDF has not been saved for offline use yet.', { status: 404 }))
    );
    return;
  }

  // Never cache API calls, database traffic or private file links.
  if (
    url.pathname.startsWith('/api/') ||
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('drive.google.com')
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html').then((res) => res || Response.error()))
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
