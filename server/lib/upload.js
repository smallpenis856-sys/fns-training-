// Upload routing. The trainee never chooses where a file goes:
//   - any video OR any file larger than 25 MB → Google Drive
//   - everything else → Supabase Storage
// When Google Drive is not connected we fall back to Supabase Storage up to the
// 50 MB free-tier limit and tell the trainee clearly when a file is too big.
import supabase from '../../api/db-client.js';
import {
  BUCKET_SUBMISSIONS,
  BUCKET_TASKS,
  LARGE_FILE_BYTES,
  MAX_SUPABASE_BYTES,
  safeFileName,
} from './util.js';
import { createResumableSession, ensureSubmissionFolder, isDriveReady } from './drive.js';

export function isVideoFile(fileName, mimeType) {
  if (String(mimeType || '').startsWith('video/')) return true;
  return /\.(mp4|mov|avi|mkv|webm|m4v|mpeg|mpg|wmv|flv)$/i.test(String(fileName || ''));
}

export function needsDrive(fileName, mimeType, size) {
  return isVideoFile(fileName, mimeType) || Number(size || 0) > LARGE_FILE_BYTES;
}

async function signedUploadUrl(bucket, path) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(path);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export async function createSubmissionUploadTarget({
  task,
  trainee,
  fileName,
  mimeType,
  size,
}) {
  const cleanName = safeFileName(fileName);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const wantsDrive = needsDrive(fileName, mimeType, size);

  if (wantsDrive && (await isDriveReady())) {
    const { folderId } = await ensureSubmissionFolder(task.title, trainee.full_name);
    const sessionUri = await createResumableSession({
      fileName: cleanName,
      mimeType: mimeType || 'application/octet-stream',
      folderId,
    });
    return {
      provider: 'drive',
      sessionUri,
      folderId,
      fileName: cleanName,
      mimeType: mimeType || 'application/octet-stream',
      size: Number(size || 0),
    };
  }

  if (Number(size || 0) > MAX_SUPABASE_BYTES) {
    throw new Error(
      'This file is larger than 50 MB. Ask your Admin Officer to connect Google Drive so large files and videos can be uploaded.'
    );
  }

  const path = `${trainee.id}/${task.id}/${stamp}-${cleanName}`;
  const signedUrl = await signedUploadUrl(BUCKET_SUBMISSIONS, path);
  return {
    provider: 'supabase',
    signedUrl,
    path,
    fileName: cleanName,
    mimeType: mimeType || 'application/octet-stream',
    size: Number(size || 0),
    fallback: wantsDrive ? 'drive-not-connected' : undefined,
  };
}

export async function getEventImageViewUrl(publicUrl) {
  const marker = '/storage/v1/object/public/task-files/';
  if (!String(publicUrl || '').includes(marker)) return publicUrl;
  const path = decodeURIComponent(String(publicUrl).split(marker)[1].split('?')[0]);
  const { data, error } = await supabase.storage.from(BUCKET_TASKS).createSignedUrl(path, 3600);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export async function createEventImageUploadTarget({ fileName, mimeType, size }) {
  const cleanName = safeFileName(fileName);
  if (!String(mimeType || '').startsWith('image/')) throw new Error('Event picture must be an image.');
  if (Number(size || 0) > 10 * 1024 * 1024) throw new Error('Event image must be 10 MB or smaller.');
  const path = `event-images/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${cleanName}`;
  const signedUrl = await signedUploadUrl(BUCKET_TASKS, path);
  const { data } = supabase.storage.from(BUCKET_TASKS).getPublicUrl(path);
  return { provider: 'supabase', signedUrl, path, publicUrl: data.publicUrl, fileName: cleanName, mimeType, size: Number(size || 0) };
}

export async function createGalleryUploadTarget({ fileName, mimeType, size }) {
  const cleanName = safeFileName(fileName);
  if (!String(mimeType || '').startsWith('image/')) throw new Error('Gallery photo must be an image.');
  if (Number(size || 0) > 10 * 1024 * 1024) throw new Error('Gallery photo must be 10 MB or smaller.');
  const path = `gallery/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${cleanName}`;
  const signedUrl = await signedUploadUrl(BUCKET_TASKS, path);
  const { data } = supabase.storage.from(BUCKET_TASKS).getPublicUrl(path);
  return { provider: 'supabase', signedUrl, path, publicUrl: data.publicUrl, fileName: cleanName, mimeType, size: Number(size || 0) };
}

export async function createTaskUploadTarget({ taskId, fileName, mimeType, size }) {
  const cleanName = safeFileName(fileName);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `task-${taskId || 'new'}/${stamp}-${cleanName}`;
  const signedUrl = await signedUploadUrl(BUCKET_TASKS, path);
  return {
    provider: 'supabase',
    signedUrl,
    path,
    fileName: cleanName,
    mimeType: mimeType || 'application/octet-stream',
    size: Number(size || 0),
  };
}
