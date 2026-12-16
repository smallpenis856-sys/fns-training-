import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Download, ExternalLink, FileText, Loader2, X } from 'lucide-react';
import { formatBytes, isAudio, isImage, isPdf, isVideo } from '../lib/format';
import { Button } from './ui';
import { useScrollLock } from '../lib/useScrollLock';

export interface PreviewFile {
  name: string;
  url: string | null;
  mime?: string | null;
  size?: number | null;
  provider?: 'supabase' | 'drive';
  driveFileId?: string | null;
}

function drivePreviewUrl(fileId: string) {
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

function driveViewUrl(fileId: string) {
  return `https://drive.google.com/file/d/${fileId}/view`;
}

function TextPreview({ url }: { url: string }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(url)
      .then((res) => res.text())
      .then((value) => {
        if (active) setText(value.slice(0, 20000));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (failed) return <p className="p-6 text-sm text-slate-500">Could not read this file.</p>;
  if (text === null) {
    return (
      <div className="flex items-center justify-center p-10 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }
  return (
    <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap p-5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
      {text}
    </pre>
  );
}

export function FilePreview({
  file,
  onClose,
}: {
  file: PreviewFile | null;
  onClose: () => void;
}) {
  useScrollLock(file !== null);
  if (!file) return null;

  const isDrive = file.provider === 'drive' && file.driveFileId;
  const url = isDrive ? drivePreviewUrl(file.driveFileId as string) : file.url;
  const downloadUrl = file.url ? `${file.url}${file.url.includes('?') ? '&' : '?'}download=${encodeURIComponent(file.name)}` : null;

  let body: ReactElement;
  if (!url) {
    body = (
      <div className="p-10 text-center text-sm text-slate-500">
        This file cannot be previewed here.
      </div>
    );
  } else if (isDrive) {
    body = (
      <iframe
        title={file.name}
        src={url}
        className="h-[70vh] w-full bg-slate-100 dark:bg-slate-950"
        allow="autoplay"
      />
    );
  } else if (isImage(file.mime, file.name)) {
    body = (
      <div className="flex max-h-[70vh] items-center justify-center overflow-auto bg-slate-100 p-4 dark:bg-slate-950">
        <img src={url} alt={file.name} className="max-h-[64vh] w-auto rounded-lg" />
      </div>
    );
  } else if (isVideo(file.mime, file.name)) {
    body = (
      <video
        src={url}
        controls
        className="max-h-[70vh] w-full bg-black"
        controlsList="nodownload"
      />
    );
  } else if (isAudio(file.mime, file.name)) {
    body = (
      <div className="flex flex-col items-center gap-4 p-10">
        <audio src={url} controls className="w-full max-w-md" />
      </div>
    );
  } else if (isPdf(file.mime, file.name)) {
    body = (
      <iframe
        title={file.name}
        src={url}
        className="h-[70vh] w-full bg-slate-100 dark:bg-slate-950"
      />
    );
  } else if (/\.(txt|csv|md|json|log|xml)$/i.test(file.name)) {
    body = <TextPreview url={url} />;
  } else if (/\.(docx?|xlsx?|pptx?|odt|ods)$/i.test(file.name)) {
    body = (
      <iframe
        title={file.name}
        src={`https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`}
        className="h-[70vh] w-full bg-slate-100 dark:bg-slate-950"
      />
    );
  } else {
    body = (
      <div className="flex flex-col items-center gap-3 p-12 text-center">
        <FileText className="h-10 w-10 text-slate-400" />
        <p className="text-sm text-slate-600 dark:text-slate-300">
          This file type cannot be shown inside the app. Use the download button below.
        </p>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex h-dvh items-end justify-center overscroll-contain bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="mb-[calc(12px+env(safe-area-inset-bottom))] flex max-h-[calc(100dvh-env(safe-area-inset-top)-24px)] w-[calc(100%-24px)] max-w-5xl flex-col overflow-hidden overscroll-contain rounded-[30px] border border-black/5 bg-white shadow-[0_12px_32px_rgba(0,0,0,0.16),0_2px_8px_rgba(0,0,0,0.08)] dark:border-white/10 dark:bg-slate-900 sm:mb-0 sm:max-h-[calc(100dvh-2rem)] sm:w-full sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-slate-300/80 sm:hidden dark:bg-slate-600/80" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:px-5">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50 sm:text-base">
              {file.name}
            </p>
            {file.size ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{formatBytes(file.size)}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-auto">{body}</div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800 sm:px-5">
          {isDrive ? (
            <a
              href={driveViewUrl(file.driveFileId as string)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ExternalLink className="h-4 w-4" />
              Open in Drive
            </a>
          ) : null}
          {downloadUrl ? (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700"
            >
              <Download className="h-4 w-4" />
              Download
            </a>
          ) : null}
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
