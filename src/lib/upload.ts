import { apiSend } from './api';

export interface UploadTarget {
  provider: 'supabase' | 'drive';
  fileName: string;
  mimeType: string;
  size: number;
  signedUrl?: string;
  path?: string;
  sessionUri?: string;
  folderId?: string;
  fallback?: string;
}

export interface UploadedFile {
  fileName: string;
  mimeType: string;
  size: number;
  provider: 'supabase' | 'drive';
  path?: string;
  driveFileId?: string;
  folderId?: string;
}

function xhrPut(
  url: string,
  body: Blob | FormData,
  headers: Record<string, string>,
  onProgress: (fraction: number) => void
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    Object.entries(headers).forEach(([key, value]) => xhr.setRequestHeader(key, value));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
    xhr.onerror = () => reject(new Error('Network error while uploading. Please try again.'));
    xhr.send(body);
  });
}

async function uploadToSupabase(
  target: UploadTarget,
  file: File,
  onProgress: (fraction: number) => void
) {
  const url = target.signedUrl as string;
  const attempt = await xhrPut(
    url,
    file,
    { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'true' },
    onProgress
  );
  if (attempt.status >= 200 && attempt.status < 300) return;
  // Fallback: multipart form upload (some storage gateways expect it).
  const form = new FormData();
  form.append('', file, file.name);
  const retry = await xhrPut(url, form, { 'x-upsert': 'true' }, onProgress);
  if (retry.status < 200 || retry.status >= 300) {
    throw new Error(`Upload failed (${retry.status}). Please try again.`);
  }
}

// Google Drive resumable upload, sent in 8 MB chunks (multiple of 256 KB).
const CHUNK_SIZE = 8 * 1024 * 1024;

async function uploadToDrive(
  target: UploadTarget,
  file: File,
  onProgress: (fraction: number) => void
): Promise<string> {
  const sessionUri = target.sessionUri as string;
  let offset = 0;
  while (offset < file.size) {
    const end = Math.min(offset + CHUNK_SIZE, file.size);
    const chunk = file.slice(offset, end);
    const res = await xhrPut(
      sessionUri,
      chunk,
      {
        'Content-Type': file.type || 'application/octet-stream',
        'Content-Length': String(end - offset),
        'Content-Range': `bytes ${offset}-${end - 1}/${file.size}`,
      },
      (fraction) => onProgress((offset + fraction * (end - offset)) / file.size)
    );
    if (res.status === 308 || res.status === 204) {
      offset = end;
      onProgress(offset / file.size);
      continue;
    }
    if (res.status >= 200 && res.status < 300) {
      onProgress(1);
      try {
        return JSON.parse(res.text).id as string;
      } catch {
        throw new Error('Google Drive did not return the uploaded file.');
      }
    }
    throw new Error(`Google Drive upload failed (${res.status}).`);
  }
  throw new Error('Google Drive upload did not finish.');
}

export async function uploadSubmissionFile(
  taskId: number,
  file: File,
  onProgress: (fraction: number) => void,
  preferredName = file.name
): Promise<UploadedFile> {
  const target = await apiSend<UploadTarget & { driveReady?: boolean }>(
    '/api/submissions?action=upload-target',
    'POST',
    {
      taskId,
      fileName: preferredName,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
    }
  );

  if (target.provider === 'drive') {
    const driveFileId = await uploadToDrive(target, file, onProgress);
    return {
      fileName: target.fileName,
      mimeType: target.mimeType,
      size: file.size,
      provider: 'drive',
      driveFileId,
      folderId: target.folderId,
    };
  }

  await uploadToSupabase(target, file, onProgress);
  return {
    fileName: target.fileName,
    mimeType: target.mimeType,
    size: file.size,
    provider: 'supabase',
    path: target.path,
  };
}

export async function uploadEventImage(file: File, onProgress: (fraction: number) => void) {
  const target = await apiSend<UploadTarget & { publicUrl: string }>(
    '/api/events?action=image-upload-target', 'POST',
    { fileName: file.name, mimeType: file.type, size: file.size }
  );
  await uploadToSupabase(target, file, onProgress);
  const view = await apiSend<{ url: string }>('/api/events?action=image-view-url', 'POST', { publicUrl: target.publicUrl });
  return { path: target.path, publicUrl: target.publicUrl, viewUrl: view.url };
}

export async function uploadGalleryPhoto(
  file: File,
  onProgress: (fraction: number) => void
): Promise<UploadedFile> {
  const target = await apiSend<UploadTarget>(
    '/api/gallery?action=upload-target',
    'POST',
    { fileName: file.name, mimeType: file.type, size: file.size }
  );
  await uploadToSupabase(target, file, onProgress);
  return {
    fileName: target.fileName,
    mimeType: target.mimeType,
    size: file.size,
    provider: 'supabase',
    path: target.path,
  };
}

export async function uploadTaskFile(
  taskId: number | null,
  file: File,
  onProgress: (fraction: number) => void
): Promise<UploadedFile> {
  const target = await apiSend<UploadTarget>(
    '/api/tasks?action=upload-target',
    'POST',
    {
      taskId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
    }
  );
  await uploadToSupabase(target, file, onProgress);
  return {
    fileName: target.fileName,
    mimeType: target.mimeType,
    size: file.size,
    provider: 'supabase',
    path: target.path,
  };
}
