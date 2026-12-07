// Google Drive integration for the Admin Officer's personal Google account.
// Service accounts cannot write to a personal My Drive, so we use OAuth with a
// long-lived refresh token (stored in env vars / server-side settings).
//
// To switch to a Google Workspace Shared Drive later, set
// GOOGLE_DRIVE_SHARED_DRIVE_ID — every call already passes supportsAllDrives
// and, when configured, the shared drive id.
import supabase from '../../api/db-client.js';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

async function storedRefreshToken() {
  if (process.env.GOOGLE_DRIVE_REFRESH_TOKEN) return process.env.GOOGLE_DRIVE_REFRESH_TOKEN;
  const { data } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'drive_refresh_token')
    .maybeSingle();
  return data?.value || '';
}

export async function driveStatus() {
  const hasClient = Boolean(
    process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_CLIENT_SECRET
  );
  const token = await storedRefreshToken();
  const { data: email } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'drive_connected_email')
    .maybeSingle();
  return {
    clientConfigured: hasClient,
    connected: Boolean(hasClient && token),
    connectedEmail: email?.value || '',
    rootFolderId: process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || '',
    sharedDriveId: process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID || '',
  };
}

export async function isDriveReady() {
  const s = await driveStatus();
  return s.connected;
}

function driveParams(extra = {}) {
  const params = new URLSearchParams({ supportsAllDrives: 'true', ...extra });
  if (process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID) {
    params.set('driveId', process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID);
    params.set('includeItemsFromAllDrives', 'true');
    params.set('corpora', 'drive');
  }
  return params;
}

export async function getAccessToken() {
  const refreshToken = await storedRefreshToken();
  if (!refreshToken) throw new Error('Google Drive is not connected.');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_DRIVE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET || '',
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error_description || json.error || 'Could not refresh Google token');
  }
  return json.access_token;
}

async function authedFetch(url, init = {}) {
  const token = await getAccessToken();
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Drive error ${res.status}: ${text.slice(0, 300)}`);
  }
  return res;
}

/** Find a folder by name inside a parent, or create it. */
export async function ensureFolder(name, parentId) {
  const token = await getAccessToken();
  const safeName = String(name).replace(/'/g, "\\'");
  const q = `name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${
    parentId ? ` and '${parentId}' in parents` : ''
  }`;
  const params = driveParams({
    q,
    fields: 'files(id,name)',
    pageSize: '10',
  });
  const listRes = await authedFetch(`${DRIVE_API}/files?${params.toString()}`);
  const list = await listRes.json();
  if (list.files && list.files.length > 0) return list.files[0].id;

  const body = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    ...(parentId ? { parents: [parentId] } : {}),
  };
  const createRes = await authedFetch(`${DRIVE_API}/files?${driveParams({ fields: 'id' })}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const created = await createRes.json();
  void token;
  return created.id;
}

/** Creates "Task name / Trainee name" and returns the deepest folder id. */
export async function ensureSubmissionFolder(taskTitle, traineeName) {
  const root = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || '';
  const taskFolder = await ensureFolder(taskTitle, root || null);
  const traineeFolder = await ensureFolder(traineeName, taskFolder);
  return { taskFolderId: taskFolder, folderId: traineeFolder };
}

/** Starts a resumable upload session; the browser then streams chunks to it. */
export async function createResumableSession({ fileName, mimeType, folderId }) {
  const params = driveParams({ uploadType: 'resumable', fields: 'id,name,webViewLink' });
  const res = await authedFetch(`${UPLOAD_API}/files?${params.toString()}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType || 'application/octet-stream',
    },
    body: JSON.stringify({
      name: fileName,
      mimeType: mimeType || 'application/octet-stream',
      ...(folderId ? { parents: [folderId] } : {}),
    }),
  });
  const location = res.headers.get('location');
  if (!location) throw new Error('Google Drive did not return an upload session.');
  return location;
}

export async function getFileMeta(fileId) {
  const res = await authedFetch(
    `${DRIVE_API}/files/${fileId}?${driveParams({ fields: 'id,name,mimeType,webViewLink,size' })}`
  );
  return res.json();
}

export async function deleteFile(fileId) {
  const token = await getAccessToken();
  await fetch(`${DRIVE_API}/files/${fileId}?supportsAllDrives=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** Upload a small buffer (used by "Export to Google Sheets/Drive"). */
export async function uploadBuffer({ buffer, fileName, mimeType, folderId, convertToSheet }) {
  const metadata = {
    name: fileName,
    ...(folderId ? { parents: [folderId] } : {}),
    ...(convertToSheet
      ? { mimeType: 'application/vnd.google-apps.spreadsheet' }
      : { mimeType }),
  };
  const boundary = `internship${Date.now()}`;
  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--`);
  const body = Buffer.concat([preamble, buffer, epilogue]);
  const res = await authedFetch(
    `${UPLOAD_API}/files?${driveParams({ uploadType: 'multipart', fields: 'id,name,webViewLink' })}`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  return res.json();
}

export function oauthRedirectUri() {
  return (
    process.env.GOOGLE_DRIVE_REDIRECT_URI ||
    `${process.env.APP_URL || ''}/api/drive?action=callback`
  );
}

export function buildConsentUrl(state) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_DRIVE_CLIENT_ID || '',
    redirect_uri: oauthRedirectUri(),
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeCode(code) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_DRIVE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET || '',
      redirect_uri: oauthRedirectUri(),
      grant_type: 'authorization_code',
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error_description || 'Google sign-in failed');
  let email = '';
  try {
    const profile = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${json.access_token}` },
    });
    const pj = await profile.json();
    email = pj.email || '';
  } catch {
    email = '';
  }
  return { refreshToken: json.refresh_token, email };
}
