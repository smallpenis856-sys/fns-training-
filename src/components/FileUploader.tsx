import { useRef, useState } from 'react';
import { CheckCircle2, FileUp, Loader2, Trash2, AlertCircle } from 'lucide-react';
import { formatBytes } from '../lib/format';
import type { UploadedFile } from '../lib/upload';
import { Button } from './ui';

interface Item {
  id: string;
  name: string;
  size: number;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  error?: string;
  result?: UploadedFile;
}

export function FileUploader({
  upload,
  onChange,
  disabled = false,
  label = 'Add files',
  hint = 'Any file type. Videos and files over 25 MB are stored in Google Drive automatically.',
  compact = false,
}: {
  upload: (file: File, onProgress: (fraction: number) => void) => Promise<UploadedFile>;
  onChange: (files: UploadedFile[]) => void;
  disabled?: boolean;
  label?: string;
  hint?: string;
  compact?: boolean;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const publish = (next: Item[]) => {
    onChange(next.filter((i) => i.status === 'done' && i.result).map((i) => i.result as UploadedFile));
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const created: Item[] = files.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      size: file.size,
      progress: 0,
      status: 'uploading',
    }));
    setItems((prev) => {
      const next = [...prev, ...created];
      return next;
    });

    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const item = created[index];
      try {
        const result = await upload(file, (fraction) => {
          setItems((prev) =>
            prev.map((i) => (i.id === item.id ? { ...i, progress: Math.min(1, fraction) } : i))
          );
        });
        setItems((prev) => {
          const next = prev.map((i) =>
            i.id === item.id ? { ...i, status: 'done' as const, progress: 1, result } : i
          );
          publish(next);
          return next;
        });
      } catch (err) {
        setItems((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? {
                  ...i,
                  status: 'error' as const,
                  error: err instanceof Error ? err.message : 'Upload failed',
                }
              : i
          )
        );
      }
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const remove = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((i) => i.id !== id);
      publish(next);
      return next;
    });
  };

  const uploading = items.some((i) => i.status === 'uploading');

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!disabled) void handleFiles(event.dataTransfer.files);
        }}
        className={`rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 ${compact ? 'p-3' : 'p-5'} text-center dark:border-slate-700 dark:bg-slate-950/50`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => void handleFiles(event.target.files)}
          disabled={disabled}
        />
        <div className={`flex flex-col items-center ${compact ? 'gap-1.5' : 'gap-2'}`}>
          <div className={`flex items-center justify-center rounded-2xl bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300 ${compact ? 'h-8 w-8 rounded-xl' : 'h-12 w-12'}`}>
            <FileUp className={compact ? 'h-4 w-4' : 'h-6 w-6'} />
          </div>
          <Button
            type="button"
            variant="secondary"
            size={compact ? 'sm' : 'md'}
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
          >
            {label}
          </Button>
          <p className="max-w-sm text-xs text-slate-500 dark:text-slate-400">{hint}</p>
        </div>
      </div>

      {items.length > 0 ? (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-3">
                {item.status === 'uploading' ? (
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-teal-600" />
                ) : item.status === 'done' ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {item.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatBytes(item.size)}
                    {item.result?.provider === 'drive' ? ' · Google Drive' : ''}
                  </p>
                </div>
                {item.status !== 'uploading' ? (
                  <button
                    type="button"
                    onClick={() => remove(item.id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
              {item.status === 'uploading' ? (
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-teal-600 transition-all"
                    style={{ width: `${Math.round(item.progress * 100)}%` }}
                  />
                </div>
              ) : null}
              {item.status === 'error' ? (
                <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {item.error}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {uploading ? (
        <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
          Uploading… please keep this page open until it finishes.
        </p>
      ) : null}
    </div>
  );
}
