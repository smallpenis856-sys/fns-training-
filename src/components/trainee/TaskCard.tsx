import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { whatsappLink } from '../../lib/format';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Download,
  Eye,
  FileText,
  Send,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import type { Submission, Task, TaskFile } from '../../lib/types';
import { countdown, formatBytes, formatDate, formatDateTime, formatTime, isPdf, pktDateInput } from '../../lib/format';
import { cacheTaskPdfOffline, getCachedTaskPdfUrl } from '../../lib/offlineTaskPdfs';
import { isOverdue, latestSubmission, taskStatus } from '../../lib/taskStatus';
import { apiGet, apiSend } from '../../lib/api';
import { uploadSubmissionFile } from '../../lib/upload';
import type { UploadedFile } from '../../lib/upload';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, ConfirmDialog, Modal, inputClass } from '../ui';
import { GradeChip, LateChip, StatusChip } from '../StatusChip';
import { FilePreview } from '../FilePreview';
import type { PreviewFile } from '../FilePreview';
import { FileUploader } from '../FileUploader';

interface Props {
  task: Task;
  now: number;
  variant: 'current' | 'attention' | 'history';
  onChanged: () => void | Promise<void>;
}

function SubmissionRow({
  submission,
  onChanged,
}: {
  submission: Submission;
  onChanged: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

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
          {formatDateTime(submission.submitted_at)}
        </span>
        {submission.status === 'approved' ? (
          <StatusChip status="approved" size="sm" />
        ) : submission.status === 'rejected' ? (
          <StatusChip status="rejected" size="sm" />
        ) : (
          <StatusChip status="submitted" size="sm" />
        )}
        {submission.is_late ? <LateChip size="sm" /> : null}
        {submission.grade ? <GradeChip grade={submission.grade} /> : null}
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

      <ul className="mt-2 space-y-1">
        {submission.files.map((file) => (
          <li key={file.id} className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate break-anywhere">{file.file_name}</span>
            <span className="ml-auto shrink-0">{formatDateTime(file.uploaded_at)}</span>
          </li>
        ))}
      </ul>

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

export function TaskCard({ task, now, variant, onChanged }: Props) {
  const toast = useToast();
  const { profile } = useAuth();
  const [expanded, setExpanded] = useState(variant !== 'history');
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submitGuard = useRef(false);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [undoSeconds, setUndoSeconds] = useState(0);
  const [successSubmission, setSuccessSubmission] = useState<{
    id: number;
    submitted_at: string;
    is_late: boolean;
  } | null>(null);
  const [loadingFile, setLoadingFile] = useState<number | null>(null);

  const status = taskStatus(task);
  const overdue = isOverdue(task, now);
  const latest = latestSubmission(task);
  const timer = countdown(task.deadline, now);
  const earlyBonusWindow = 48 * 60 * 60 * 1000;
  const deadlineIsToday = pktDateInput(task.deadline) === pktDateInput(new Date(now).toISOString());
  const deadlineNudge =
    timer.ms < 0
      ? {
          text: '⚠️ Overdue — Submit ASAP (-1 late penalty applies)',
          tone: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200',
        }
      : timer.ms >= earlyBonusWindow
      ? {
          text: `⚡ Submit within ${countdown(task.deadline, now + earlyBonusWindow).text.replace(/ left$/, '')} to get +2 Early Bonus!`,
          tone: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
        }
      : {
          text: `🕒 Early bonus ended — Submit before ${deadlineIsToday ? '11:59 PM tonight' : `${formatDate(task.deadline)} at ${formatTime(task.deadline)}`} for +1 On-Time Bonus`,
          tone: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-200',
        };
  const anyLate = (task.submissions || []).some((s) => s.is_late);
  const reviewed = (task.submissions || []).find((s) => s.reviewed_at);

  useEffect(() => {
    if (!successSubmission) { setUndoSeconds(0); return; }
    setUndoSeconds(10);
    const endsAt = Date.now() + 10000;
    const timerId = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setUndoSeconds(remaining);
      if (remaining === 0) window.clearInterval(timerId);
    }, 250);
    return () => window.clearInterval(timerId);
  }, [successSubmission]);

  const openFile = async (file: TaskFile, download = false) => {
    setLoadingFile(file.id);
    try {
      const pdfFile = isPdf(file.mime_type, file.file_name);
      if (!download && pdfFile) {
        const cachedUrl = await getCachedTaskPdfUrl(file.id);
        if (cachedUrl) {
          setPreview({
            name: file.file_name,
            url: cachedUrl,
            mime: file.mime_type,
            size: file.size_bytes,
            provider: 'supabase',
          });
          return;
        }
      }
      const res = await apiGet<{ url: string; file_name: string; mime_type: string }>(
        `/api/tasks?action=file-url&fileId=${file.id}`
      );
      if (download) {
        const link = document.createElement('a');
        link.href = `${res.url}&download=${encodeURIComponent(res.file_name)}`;
        link.target = '_blank';
        link.rel = 'noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        const offlineUrl = pdfFile
          ? await cacheTaskPdfOffline(file.id, res.url, res.file_name, res.mime_type)
          : null;
        if (pdfFile) {
          toast.push(
            offlineUrl
              ? 'PDF saved for offline viewing on this device.'
              : 'PDF opened, but it could not be saved offline. Keep an internet connection to view it.',
            offlineUrl ? 'success' : 'error'
          );
        }
        setPreview({
          name: res.file_name,
          url: offlineUrl || res.url,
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

  const cleanName = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '');
  const uploadForTask = (file: File, progress: (fraction: number) => void) => {
    const week = task.title.match(/week\s*([0-9]+)/i)?.[1];
    const prefix = week ? `Week${week}` : cleanName(task.title).slice(0, 24);
    const attempt = (task.submissions?.length || 0) + 1;
    const preferred = `${prefix}_${cleanName(profile?.full_name || 'Trainee')}_Attempt${attempt}.${file.name.split('.').pop() || 'file'}`;
    return uploadSubmissionFile(task.id, file, progress, preferred);
  };

  const totalUploadBytes = files.reduce((total, file) => total + file.size, 0);

  const submit = async () => {
    if (files.length === 0) {
      toast.push('Please add at least one file before submitting.', 'error');
      return;
    }
    if (submitGuard.current) return;
    submitGuard.current = true;
    setSubmitting(true);
    try {
      const result = await apiSend<{
        submission: { id: number; submitted_at: string; is_late: boolean };
      }>('/api/submissions', 'POST', { taskId: task.id, note, files });
      setSubmitConfirmOpen(false);
      setSuccessSubmission(result.submission);
      setFiles([]);
      setNote('');
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not submit.', 'error');
    } finally {
      submitGuard.current = false;
      setSubmitting(false);
    }
  };

  const submittedAt = successSubmission
    ? `${new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Karachi',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(new Date(successSubmission.submitted_at))} at ${new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Karachi',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(successSubmission.submitted_at))}`
    : '';

  const closeSuccess = () => {
    setSuccessSubmission(null);
    void onChanged();
  };

  const alertTone =
    variant === 'attention'
      ? overdue
        ? 'border-rose-300 dark:border-rose-900/70'
        : 'border-amber-300 dark:border-amber-900/70'
      : '';

  return (
    <Card className={`overflow-hidden ${alertTone}`}>
      <div className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            {variant === 'current' ? (
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-teal-600 dark:text-teal-400">
                This week’s task
              </p>
            ) : null}
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50 sm:text-xl">
              {task.title}
            </h2>
            <a href={whatsappLink('', `Hi, I am ${profile?.full_name || 'a trainee'} (${profile?.username || ''}). I need help with Week 3 Task: ${task.title}`)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"><MessageSquare className="h-3.5 w-3.5" /> Ask About This</a>
            <p className="mt-1 flex items-start gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Due {formatDateTime(task.deadline)}</span>
            </p>
            {variant !== 'history' && status !== 'submitted' && status !== 'approved' ? (
              <p className={`mt-3 rounded-xl border px-3 py-2 text-sm font-bold ${deadlineNudge.tone}`}>
                {deadlineNudge.text}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={status} />
            {anyLate ? <LateChip /> : null}
            {variant !== 'history' ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold sm:text-sm ${
                  timer.overdue
                    ? 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200'
                    : timer.urgent
                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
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
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300 break-anywhere">
                {task.description}
              </p>
            ) : null}

            <div>
              <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                Task files
              </h3>
              <ul className="space-y-2">
                {task.files.map((file, index) => (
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
                    <div className="flex gap-2 sm:ml-auto">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Eye className="h-4 w-4" />}
                        onClick={() => void openFile(file)}
                        loading={loadingFile === file.id}
                      >
                        View
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Download className="h-4 w-4" />}
                        onClick={() => void openFile(file, true)}
                        loading={loadingFile === file.id}
                      >
                        Download
                      </Button>
                      {index === 0 && variant !== 'history' ? (
                        <Button
                          size="sm"
                          icon={<Send className="h-4 w-4" />}
                          onClick={() => setSubmitConfirmOpen(true)}
                          loading={submitting}
                          disabled={files.length === 0}
                        >
                          Submit
                        </Button>
                      ) : null}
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
                  {reviewed.grade ? <GradeChip grade={reviewed.grade} /> : null}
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
                    />
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  File names and upload times are shown here. Uploaded files stay with your Admin
                  Officer for review.
                </p>
              </div>
            ) : null}

            {variant !== 'history' ? (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                <div>
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {latest ? 'Submit again' : 'Submit your work'}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    You can submit as many times as you need — for example after a rejection, or
                    to improve your grade.
                  </p>
                </div>
                <FileUploader
                  upload={uploadForTask}
                  onChange={setFiles}
                />
                <textarea
                  className={`${inputClass} min-h-24`}
                  placeholder="Optional note for your Admin Officer"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={2000}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={submitConfirmOpen}
        title="Confirm your submission"
        message={`Selected files: ${files.length} (${formatBytes(totalUploadBytes)}). Kya aap ne PDF form ke saare fields fill aur save kar liye hain?`}
        confirmLabel="Submit files"
        busy={submitting}
        onConfirm={() => void submit()}
        onCancel={() => setSubmitConfirmOpen(false)}
      />

      <Modal
        open={Boolean(successSubmission)}
        onClose={closeSuccess}
        title="Submission received"
      >
        <div className="flex flex-col items-center py-5 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <Send className="h-8 w-8" />
          </div>
          <h3 className="mt-4 text-xl font-extrabold text-emerald-800 dark:text-emerald-300">
            Submitted Successfully
          </h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            on {submittedAt}
          </p>
          <p className="mt-3 rounded-full bg-emerald-100 px-3 py-1.5 text-sm font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
            {successSubmission?.is_late ? 'Late Submission' : 'On Time / Early Bonus Eligible'}
          </p>
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            Your files are with the Admin Officer for review.
          </p>
          <Button className="mt-3" variant="secondary" disabled={undoSeconds === 0} onClick={async () => { if (!successSubmission || undoSeconds === 0) return; try { await apiSend('/api/submissions', 'DELETE', { id: successSubmission.id }); setSuccessSubmission(null); toast.push('Submission undone and its uploaded files removed.', 'success'); await onChanged(); } catch (err) { toast.push(err instanceof Error ? err.message : 'Could not undo submission.', 'error'); } }}>Undo submission ({undoSeconds}s)</Button>
          <Button className="mt-2" onClick={closeSuccess}>Done</Button>
        </div>
      </Modal>

      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </Card>
  );
}
