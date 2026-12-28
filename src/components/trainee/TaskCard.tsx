import { useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { whatsappLink } from '../../lib/format';
import { WhatsAppIcon } from '../WhatsAppIcon';
import {
  AlertTriangle,
  ChevronDown,
  Check,
  Clock,
  Download,
  Eye,
  FileText,
  Send,
  Trash2,
  MessageSquare,
  Timer,
} from 'lucide-react';
import type { Submission, SubmissionFileMeta, Task, TaskFile } from '../../lib/types';
import { countdown, formatBytes, formatDate } from '../../lib/format';
import { isOverdue, latestSubmission, taskStatus } from '../../lib/taskStatus';
import { apiGet, apiSend } from '../../lib/api';
import { uploadSubmissionFile } from '../../lib/upload';
import type { UploadedFile } from '../../lib/upload';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, ConfirmDialog, Modal, inputClass } from '../ui';
import { LateChip, StatusChip } from '../StatusChip';
import { FilePreview } from '../FilePreview';
import type { PreviewFile } from '../FilePreview';
import { FileUploader } from '../FileUploader';
import { FormattedText } from '../FormattedText';

interface Props {
  task: Task;
  now: number;
  variant: 'current' | 'attention' | 'history';
  onChanged: () => void | Promise<void>;
  highlighted?: boolean;
}

function SubmissionRow({
  submission,
  onChanged,
  onPreview,
}: {
  submission: Submission;
  onChanged: () => void | Promise<void>;
  onPreview?: (file: SubmissionFileMeta) => Promise<void>;
}) {
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [previewBusyId, setPreviewBusyId] = useState<number | null>(null);

  const previewFile = async (file: SubmissionFileMeta) => {
    if (!onPreview) return;
    setPreviewBusyId(file.id);
    try {
      await onPreview(file);
    } finally {
      setPreviewBusyId(null);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await apiSend('/api/submissions', 'DELETE', { id: submission.id });
      toast.push('Submission deleted.', 'success');
      setConfirmOpen(false);
      await onChanged();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not delete.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          Last updated {formatDate(submission.reviewed_at || submission.submitted_at)}
        </span>
        {submission.status === 'approved' ? (
          <StatusChip status="approved" size="sm" />
        ) : submission.status === 'rejected' ? (
          <StatusChip status="rejected" size="sm" />
        ) : (
          <StatusChip status="submitted" size="sm" />
        )}
        {submission.is_late ? <LateChip size="sm" /> : null}
        {submission.status === 'submitted' ? (
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        ) : null}
      </div>

      {submission.files.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {submission.files.map((file) => (
            <li key={file.id} className="text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-start gap-2">
                <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 flex-1 break-all font-medium text-slate-700 dark:text-slate-200">{file.file_name}</span>
                {onPreview ? (
                  <button
                    type="button"
                    disabled={previewBusyId === file.id}
                    onClick={() => void previewFile(file)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {previewBusyId === file.id ? 'Opening…' : 'Preview'}
                  </button>
                ) : null}
              </div>
              <p className="mt-0.5 pl-5 text-[11px]">
                {formatDate(file.uploaded_at)}
                {file.size_bytes ? ` · ${formatBytes(file.size_bytes)}` : ''}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {submission.is_historical
            ? 'This is an imported submission — no file is on record for it.'
            : 'No file is attached to this submission. Its marks were recorded by the Admin Officer.'}
        </p>
      )}

      {submission.feedback ? (
        <div className="mt-2 flex gap-2 rounded-lg bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
          <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
          <span className="break-anywhere">{submission.feedback}</span>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        title="Delete this submission?"
        message="Your uploaded files for this submission will be removed. You can upload again before the Admin Officer reviews it."
        confirmLabel="Delete submission"
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setConfirmOpen(false)}
      />
    </li>
  );
}

export function TaskCard({ task, now, variant, onChanged, highlighted = false }: Props) {
  const toast = useToast();
  const { profile, settings } = useAuth();
  const submitGuard = useRef(false);
  const [expanded, setExpanded] = useState(variant !== 'history');
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [loadingFile, setLoadingFile] = useState<number | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingLatest, setDeletingLatest] = useState(false);

  const status = taskStatus(task);
  const overdue = isOverdue(task, now);
  const timer = countdown(task.deadline, now);
  const anyLate = (task.submissions || []).some((s) => s.is_late);
  const reviewed = (task.submissions || []).find((s) => s.reviewed_at);
  const submitted = latestSubmission(task);

  const openFile = async (file: TaskFile, download = false) => {
    setLoadingFile(file.id);
    try {
      const res = await apiGet<{ url: string; file_name: string; mime_type: string }>(
        `/api/tasks?action=file-url&fileId=${file.id}`
      );
      if (download) {
        const link = document.createElement('a');
        link.href = `${res.url}${res.url.includes('?') ? '&' : '?'}download=${encodeURIComponent(res.file_name)}`;
        link.target = '_blank';
        link.rel = 'noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        setPreview({
          name: res.file_name,
          url: res.url,
          mime: res.mime_type,
          size: file.size_bytes,
          provider: 'supabase',
        });
      }
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not open the file.', 'error');
    } finally {
      setLoadingFile(null);
    }
  };

  // Preview of the trainee's own submitted file (same viewer the Admin
  // Officer uses). Drive files open via their Drive id; Supabase files get
  // a short-lived signed link from the server after an ownership check.
  const openSubmissionFile = async (file: SubmissionFileMeta) => {
    try {
      if (file.provider === 'drive' && file.drive_file_id) {
        setPreview({
          name: file.file_name,
          url: null,
          mime: file.mime_type,
          size: file.size_bytes,
          provider: 'drive',
          driveFileId: file.drive_file_id,
        });
        return;
      }
      const res = await apiGet<{
        url: string | null;
        file_name: string;
        mime_type: string | null;
        size_bytes: number | null;
        provider: string;
        drive_file_id: string | null;
      }>(`/api/submissions?action=file-url&fileId=${file.id}`);
      setPreview({
        name: res.file_name,
        url: res.url,
        mime: res.mime_type,
        size: res.size_bytes,
        provider: res.provider === 'drive' ? 'drive' : 'supabase',
        driveFileId: res.drive_file_id,
      });
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not open the file.', 'error');
    }
  };

  const deleteLatestSubmission = async () => {
    if (!submitted) return;
    setDeletingLatest(true);
    try {
      await apiSend('/api/submissions', 'DELETE', { id: submitted.id });
      toast.push('Submission deleted.', 'success');
      setDeleteConfirmOpen(false);
      await onChanged();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not delete.', 'error');
    } finally {
      setDeletingLatest(false);
    }
  };

  const cleanFilePart = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '');
  const uploadNamed = (file: File, progress: (fraction: number) => void) => {
    const week = task.title.match(/week\s*(\d+)/i)?.[1];
    const titleTag = week ? `Week${week}` : cleanFilePart(task.title).slice(0, 24);
    const attempt = (task.submissions || []).length + 1;
    const ext = file.name.includes('.') ? file.name.split('.').pop() : 'file';
    return uploadSubmissionFile(task.id, file, progress, `${titleTag}_${cleanFilePart(profile?.full_name || 'Trainee')}_Attempt${attempt}.${ext}`);
  };

  const submit = async () => {
    if (files.length === 0) {
      toast.push('Please add at least one file before submitting.', 'error');
      return;
    }
    if (submitGuard.current) return;
    submitGuard.current = true;
    setSubmitting(true);
    try {
      await apiSend<{ submission: { id: number } }>('/api/submissions', 'POST', { taskId: task.id, note, files });
      setSubmitModalOpen(false);
      toast.push('Assignment submitted and locked.', 'success');
      setFiles([]);
      setNote('');
      await onChanged();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not submit.', 'error');
    } finally {
      submitGuard.current = false;
      setSubmitting(false);
    }
  };

  const alertTone =
    variant === 'attention'
      ? overdue
        ? 'border-rose-300 dark:border-rose-900/70'
        : 'border-amber-300 dark:border-amber-900/70'
      : '';

  // Collapsed card only while awaiting review or approved. A rejected
  // submission falls through to the full card so the trainee sees the
  // feedback and can submit again.
  if (submitted && (status === 'submitted' || status === 'approved')) {
    // The card face already shows the latest submission's comment and files,
    // so the expanded section only lists earlier attempts (no duplication).
    const earlierSubmissions = task.submissions.filter((s) => s.id !== submitted.id);
    return (
      <>
        <Card id={`task-${task.id}`} className={`overflow-hidden rounded-2xl border-emerald-300 dark:border-emerald-900/70 ${highlighted ? 'ring-4 ring-teal-400 ring-offset-2' : ''}`}>
          <div className="p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="break-words text-base font-bold leading-snug text-gray-900 dark:text-slate-50">{task.title}</h2>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#146C38] dark:text-emerald-300"><Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />{status === 'approved' ? 'Approved' : 'Submitted'}</span>
              </div>
              {earlierSubmissions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                >
                  {expanded ? 'Hide' : 'Earlier submissions'}
                  <ChevronDown className={`h-3.5 w-3.5 transition ${expanded ? 'rotate-180' : ''}`} />
                </button>
              ) : null}
            </div>
            {submitted.feedback ? (
              <div className="mt-2.5 flex gap-2 rounded-lg border border-emerald-300 bg-emerald-50/70 p-2.5 text-xs leading-relaxed text-slate-700 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-slate-200">
                <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                <p className="break-anywhere"><span className="font-semibold">Admin comment:</span> {submitted.feedback}</p>
              </div>
            ) : null}
            {submitted.files.length > 0 ? (
              <ul className="mt-2.5 space-y-2">
                {submitted.files.map((file) => (
                  <li key={file.id} className="text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-start gap-2">
                      <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 flex-1 break-all font-medium text-slate-700 dark:text-slate-200">{file.file_name}</span>
                      <button
                        type="button"
                        disabled={loadingFile === file.id}
                        onClick={() => { setLoadingFile(file.id); void openSubmissionFile(file).finally(() => setLoadingFile(null)); }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {loadingFile === file.id ? 'Opening…' : 'Preview'}
                      </button>
                    </div>
                    <p className="mt-0.5 pl-5 text-[11px]">
                      {formatDate(file.uploaded_at)}
                      {file.size_bytes ? ` · ${formatBytes(file.size_bytes)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            {submitted.status === 'submitted' ? (
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete submission
                </button>
              </div>
            ) : null}
          </div>
          {expanded && earlierSubmissions.length > 0 ? (
            <div className="border-t border-emerald-100 p-3.5 dark:border-emerald-900/50">
              <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">Earlier submissions</h3>
              <ul className="space-y-2">
                {earlierSubmissions.map((submission) => (
                  <SubmissionRow
                    key={submission.id}
                    submission={submission}
                    onChanged={onChanged}
                    onPreview={openSubmissionFile}
                  />
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
        <ConfirmDialog
          open={deleteConfirmOpen}
          title="Delete this submission?"
          message="Your uploaded files for this submission will be removed. You can upload again before the Admin Officer reviews it."
          confirmLabel="Delete submission"
          danger
          busy={deletingLatest}
          onConfirm={() => void deleteLatestSubmission()}
          onCancel={() => setDeleteConfirmOpen(false)}
        />
        <FilePreview file={preview} onClose={() => setPreview(null)} />
      </>
    );
  }

  return (
    <Card id={`task-${task.id}`} className={`overflow-hidden ${alertTone} ${highlighted ? 'ring-4 ring-teal-400 ring-offset-2' : ''}`}>
      <div className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            {variant === 'current' ? (
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-teal-600 dark:text-teal-400">
                This week’s task
              </p>
            ) : null}
            <h2 className="break-words text-lg font-bold leading-snug text-gray-900 dark:text-slate-50 sm:text-xl">
              {task.title}
            </h2>
            <p className="mt-1 flex items-start gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Due {formatDate(task.deadline)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={status} />
            {anyLate ? <LateChip /> : null}
            {variant !== 'history' ? (
              <span
                className={`inline-flex min-h-9 items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold sm:text-sm ${
                  timer.overdue
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : timer.urgent
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Timer className="h-4 w-4" aria-hidden="true" />
                {timer.text}
              </span>
            ) : null}
          </div>
        </div>

        {variant === 'attention' ? (
          <div
            className={`mt-4 flex items-start gap-2.5 rounded-xl p-3 text-sm font-medium ${
              overdue
                ? 'bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
                : 'bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
            }`}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {overdue
                ? 'This task is overdue. You can still submit — it will be marked Late.'
                : status === 'rejected'
                ? 'Your submission was not approved. Read the feedback and submit again.'
                : 'You have not submitted this task yet.'}
            </span>
          </div>
        ) : null}

        {variant === 'history' ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950/50"
          >
            {expanded ? 'Hide details' : 'Show details'}
            <ChevronDown className={`h-4 w-4 transition ${expanded ? 'rotate-180' : ''}`} />
          </button>
        ) : null}

        {expanded ? (
          <div className="mt-4 space-y-5">
            {task.description ? (
              <div className="rounded-2xl border border-[#146C38]/40 bg-[#F0FDF4]/60 p-4 dark:bg-emerald-950/20">
                <p className="whitespace-pre-line break-anywhere text-sm leading-relaxed text-gray-800 dark:text-slate-200">
                  <FormattedText>{task.description}</FormattedText>
                </p>
              </div>
            ) : null}

            <div>
              <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                Task files
              </h3>
              <ul className="space-y-2">
                {task.files.map((file, fileIndex) => (
                  <li
                    key={file.id}
                    className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center dark:border-slate-800"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText className="h-5 w-5 shrink-0 text-teal-600" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100 break-anywhere">
                          {file.file_name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {formatBytes(file.size_bytes)}
                          {file.is_main ? ' · main form' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="grid w-full grid-cols-3 gap-1.5 sm:ml-auto sm:flex sm:w-auto sm:gap-2">
                      <Button
                        size="sm"
                        className="min-w-0 justify-center px-2 text-xs"
                        variant="secondary"
                        icon={<Eye className="h-4 w-4" />}
                        onClick={() => void openFile(file)}
                        loading={loadingFile === file.id}
                      >
                        View
                      </Button>
                      <Button
                        size="sm"
                        className="min-w-0 justify-center px-2 text-xs"
                        variant="secondary"
                        icon={<Download className="h-4 w-4 shrink-0" strokeWidth={2} />}
                        onClick={() => void openFile(file, true)}
                        loading={loadingFile === file.id}
                      >
                        Download
                      </Button>
                      {fileIndex === 0 && variant !== 'history' ? <Button size="sm" className="min-w-0 justify-center px-2 text-xs" icon={<Send className="h-4 w-4" />} onClick={() => setSubmitModalOpen(true)}>Submit</Button> : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {reviewed ? (
              <div
                className={`rounded-2xl border p-4 ${
                  reviewed.status === 'approved'
                    ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/40'
                    : 'border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                    {reviewed.status === 'approved' ? 'Approved' : 'Not approved'}
                  </p>
                </div>
                {reviewed.feedback ? (
                  <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200 break-anywhere">
                    {reviewed.feedback}
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                    No written feedback.
                  </p>
                )}
              </div>
            ) : null}

            {task.submissions.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                  Your submissions
                </h3>
                <ul className="space-y-2">
                  {task.submissions.map((submission) => (
                    <SubmissionRow
                      key={submission.id}
                      submission={submission}
                      onChanged={onChanged}
                      onPreview={openSubmissionFile}
                    />
                  ))}
                </ul>
              </div>
            ) : null}


          </div>
        ) : null}
        <div className="mt-4 border-t border-gray-100 pt-3 dark:border-slate-800"><a href={whatsappLink(settings?.admin_whatsapp || '', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with task: ${task.title}`)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition active:scale-[0.99] dark:bg-emerald-950/40 dark:text-emerald-300 sm:w-auto"><WhatsAppIcon /> Ask about this on WhatsApp</a></div>
      </div>

      <Modal open={submitModalOpen} onClose={() => setSubmitModalOpen(false)} title="Submit your file">
        <div className="space-y-4">
          <FileUploader upload={uploadNamed} onChange={setFiles} label="Select file to upload" />
          <textarea className={`${inputClass} min-h-24`} placeholder="Optional note for your Admin Officer" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} />
          <Button size="lg" block icon={<Send className="h-5 w-5" />} onClick={() => void submit()} loading={submitting} disabled={files.length === 0}>Submit your file</Button>
        </div>
      </Modal>

      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </Card>
  );
}
