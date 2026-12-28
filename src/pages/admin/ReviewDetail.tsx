import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  Eye,
  FileText,
  MessageSquare,
  X,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import { formatBytes, formatDateTime } from '../../lib/format';
import type { AdminSubmission } from '../../lib/types';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, Field, Skeleton, inputClass } from '../../components/ui';
import { LateChip, StatusChip } from '../../components/StatusChip';
import { FilePreview } from '../../components/FilePreview';
import type { PreviewFile } from '../../components/FilePreview';

export default function ReviewDetail() {
  const { submissionId } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [submission, setSubmission] = useState<AdminSubmission | null>(null);
  const [history, setHistory] = useState<AdminSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [lateSubmission, setLateSubmission] = useState(false);
  const [pointsAwarded, setPointsAwarded] = useState('0');
  const [feedback, setFeedback] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await apiGet<{ submission: AdminSubmission; history: AdminSubmission[] }>(
        `/api/submissions?id=${submissionId}`
      );
      setSubmission(data.submission);
      setHistory(data.history);
      setDecision(data.submission.status === 'rejected' ? 'rejected' : 'approved');
      setLateSubmission(Boolean(data.submission.is_late));
      setPointsAwarded(String(data.submission.points_is_custom ? data.submission.points_awarded ?? 0 : data.submission.task?.default_points ?? 0));
      setFeedback(data.submission.feedback || '');
      setCommentText(data.submission.feedback || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this submission.');
    } finally {
      setLoading(false);
    }
  }, [submissionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (approveNext = false) => {
    if (!submission) return;
    if (decision === 'rejected' && !feedback.trim()) {
      setFormError('Please write feedback so the trainee knows what to improve.');
      return;
    }
    setFormError('');
    setBusy(true);
    try {
      await apiSend('/api/submissions?action=review', 'POST', {
        submissionId: submission.id,
        decision,
        isLate: decision === 'approved' ? lateSubmission : submission.is_late,
        pointsAwarded: decision === 'approved' ? Number(pointsAwarded || 0) : null,
        feedback,
      });
      toast.push(
        decision === 'approved'
          ? `Approved and awarded ${pointsAwarded} points.`
          : 'Rejected.',
        'success'
      );
      if (approveNext && decision === 'approved') {
        const queue = await apiGet<{ submissions: AdminSubmission[] }>('/api/submissions?action=pending');
        const next = queue.submissions.find((item) => item.id !== submission.id);
        navigate(next ? `/admin/review/${next.id}` : '/admin/review');
      } else { await load(); }
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not save the decision.', 'error');
    } finally {
      setBusy(false);
    }
  };

  // Comment-only save for already-reviewed submissions — status and
  // points stay exactly as they are.
  const saveComment = async () => {
    if (!submission) return;
    setCommentBusy(true);
    try {
      await apiSend('/api/submissions?action=feedback', 'POST', {
        submissionId: submission.id,
        feedback: commentText,
      });
      toast.push('Comment saved. The trainee will see it on their task page.', 'success');
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not save the comment.', 'error');
    } finally {
      setCommentBusy(false);
    }
  };

  if (loading) return <Skeleton className="h-96" />;
  if (error || !submission) {
    return (
      <Card className="p-6">
        <p className="font-bold text-rose-700 dark:text-rose-300">{error || 'Not found'}</p>
        <Button className="mt-3" size="sm" to="/admin/review">
          Back to queue
        </Button>
      </Card>
    );
  }

  const alreadyReviewed = submission.status !== 'submitted';

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" to="/admin/review" icon={<ArrowLeft className="h-4 w-4" />}>
        Back to pending review
      </Button>

      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wide text-teal-600 dark:text-teal-400">
              {submission.task?.title}
            </p>
            <h1 className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-50">
              {submission.trainee?.full_name}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Submitted {formatDateTime(submission.submitted_at)} · deadline{' '}
              {formatDateTime(submission.task?.deadline)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {submission.status === 'approved' ? (
              <StatusChip status="approved" />
            ) : submission.status === 'rejected' ? (
              <StatusChip status="rejected" />
            ) : (
              <StatusChip status="submitted" />
            )}
            {submission.is_late ? <LateChip /> : null}
          </div>
        </div>

        {submission.note ? (
          <div className="mt-4 flex gap-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
            <p className="break-anywhere text-slate-700 dark:text-slate-200">{submission.note}</p>
          </div>
        ) : null}
      </Card>

      {history[0] && new Date(history[0].submitted_at).getTime() < new Date(submission.submitted_at).getTime() ? (
        <Card className="p-5">
          <h2 className="mb-3 text-base font-extrabold text-slate-900 dark:text-slate-50">
            Resubmission comparison
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-amber-950 dark:text-amber-100">Previous feedback</h3>
                <span className="text-xs text-amber-800 dark:text-amber-300">
                  {history[0].status === 'approved' ? 'Approved' : history[0].status === 'rejected' ? 'Returned for changes' : 'Submitted'}
                </span>
              </div>
              <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                {formatDateTime(history[0].reviewed_at || history[0].submitted_at)}
              </p>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {history[0].feedback?.trim() || 'No written feedback was saved for the previous submission.'}
              </p>
            </section>
            <section className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900/60 dark:bg-teal-950/30">
              <h3 className="text-sm font-extrabold text-teal-950 dark:text-teal-100">New submission</h3>
              <p className="mt-1 text-xs text-teal-800 dark:text-teal-300">
                {formatDateTime(submission.submitted_at)} · {submission.files.length} file(s)
              </p>
              {submission.note ? <p className="mt-3 whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">Trainee note: {submission.note}</p> : null}
              <ul className="mt-3 space-y-1">
                {submission.files.map((file) => <li key={file.id} className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">• {file.file_name}</li>)}
              </ul>
            </section>
          </div>
        </Card>
      ) : null}

      <Card className="p-5">
        <h2 className="mb-3 text-base font-extrabold text-slate-900 dark:text-slate-50">
          Submitted files ({submission.files.length})
        </h2>
        {submission.files.length === 0 ? (
          <p className="text-sm text-slate-500">No files attached.</p>
        ) : (
          <ul className="space-y-2">
            {submission.files.map((file) => (
              <li
                key={file.id}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center dark:border-slate-800"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText className="h-5 w-5 shrink-0 text-teal-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold break-anywhere">{file.file_name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatBytes(file.size_bytes)} · uploaded {formatDateTime(file.uploaded_at)}
                      {file.provider === 'drive' ? ' · Google Drive' : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 sm:ml-auto">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Eye className="h-4 w-4" />}
                    onClick={() =>
                      setPreview({
                        name: file.file_name,
                        url: file.url,
                        mime: file.mime_type,
                        size: file.size_bytes,
                        provider: file.provider,
                        driveFileId: file.drive_file_id,
                      })
                    }
                  >
                    Preview
                  </Button>
                  {file.provider === 'drive' && file.drive_file_id ? (
                    <a
                      href={`https://drive.google.com/file/d/${file.drive_file_id}/view`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open in Drive
                    </a>
                  ) : file.url ? (
                    <a
                      href={`${file.url}${file.url.includes('?') ? '&' : '?'}download=${encodeURIComponent(file.file_name)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Download className="h-4 w-4" />
                      Download
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {alreadyReviewed ? (
        <Card className="p-5">
          <h2 className="mb-1 text-base font-extrabold text-slate-900 dark:text-slate-50">
            Add / edit comment
          </h2>
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            This submission is already {submission.status}
            {submission.status === 'approved' && submission.points_is_custom ? ` with ${submission.points_awarded ?? 0} points` : ''}.
            Saving a comment will not change its status or marks — the trainee will see it on their task page.
          </p>
          <Field label="Comment for trainee">
            <textarea
              className={`${inputClass} min-h-28`}
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
              placeholder="Write your comment for the trainee…"
            />
          </Field>
          <div className="mt-3 flex flex-wrap gap-2">{['Well done, neat work!', 'PDF form incomplete, please fill all fields and re-submit.', 'Video link/file is unclear.', 'Please add more detail to your answers.', 'Please review the instructions and try again.'].map((text) => <button key={text} type="button" onClick={() => setCommentText(text)} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:border-teal-500 dark:border-slate-700">{text}</button>)}</div>
          <Button className="mt-4" size="lg" block loading={commentBusy} onClick={() => void saveComment()}>
            Save comment
          </Button>
        </Card>
      ) : null}

      <Card className="p-5">
        <h2 className="mb-1 text-base font-extrabold text-slate-900 dark:text-slate-50">
          {alreadyReviewed ? 'Change your decision' : 'Your decision'}
        </h2>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setDecision('approved')}
            className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${
              decision === 'approved'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40'
                : 'border-slate-200 dark:border-slate-700'
            }`}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Check className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-bold">Approve</span>
              <span className="block text-xs text-slate-500">Award points</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setDecision('rejected')}
            className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${
              decision === 'rejected'
                ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40'
                : 'border-slate-200 dark:border-slate-700'
            }`}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white">
              <X className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-bold">Reject</span>
              <span className="block text-xs text-slate-500">Ask for another attempt</span>
            </span>
          </button>
        </div>

        {decision === 'approved' ? <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="flex min-h-12 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-amber-500" checked={lateSubmission} onChange={(event) => setLateSubmission(event.target.checked)} />Late Submission</label>
          <Field label="Points Assigned"><input type="number" min="0" max="1000" step="1" className={inputClass} value={pointsAwarded} onChange={(event) => setPointsAwarded(event.target.value)} /></Field>
        </div> : null}

        <div className="mt-4">
          <Field
            label="Feedback"
            required={decision === 'rejected'}
            error={formError}
          >
            <textarea
              className={`${inputClass} min-h-28`}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              placeholder={
                decision === 'approved'
                  ? 'Optional — what did they do well?'
                  : 'What should they improve before submitting again?'
              }
            />
          </Field>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">{['Well done, neat work!', 'PDF form incomplete, please fill all fields and re-submit.', 'Video link/file is unclear.', 'Please add more detail to your answers.', 'Please review the instructions and try again.'].map((text) => <button key={text} type="button" onClick={() => setFeedback(text)} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:border-teal-500 dark:border-slate-700">{text}</button>)}</div>

        <Button className="mt-4" size="lg" block loading={busy} onClick={() => void save()}>
          {alreadyReviewed ? 'Save decision' : decision === 'approved' ? 'Approve submission' : 'Reject submission'}
        </Button>
        {!alreadyReviewed ? <Button className="mt-2" variant="secondary" size="lg" block loading={busy} disabled={decision !== 'approved'} onClick={() => void save(true)}>Approve &amp; Next</Button> : null}
      </Card>

      {history.length > 0 ? (
        <Card className="p-5">
          <h2 className="mb-3 text-base font-extrabold text-slate-900 dark:text-slate-50">
            Earlier submissions for this task
          </h2>
          <ul className="space-y-2">
            {history.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800"
              >
                <span className="font-semibold">{formatDateTime(item.submitted_at)}</span>
                {item.status === 'approved' ? (
                  <StatusChip status="approved" size="sm" />
                ) : item.status === 'rejected' ? (
                  <StatusChip status="rejected" size="sm" />
                ) : (
                  <StatusChip status="submitted" size="sm" />
                )}
                {item.is_late ? <LateChip size="sm" /> : null}
                <span className="text-xs text-slate-500">{item.files.length} file(s)</span>
                <Link
                  to={`/admin/review/${item.id}`}
                  className="ml-auto text-xs font-bold text-teal-600 hover:underline"
                >
                  Open
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
