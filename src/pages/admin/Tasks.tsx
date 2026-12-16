import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, ListChecks, FileText, Users, CalendarDays, Mail } from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import { formatDate, formatBytes, pktDateInput } from '../../lib/format';
import { uploadTaskFile } from '../../lib/upload';
import type { UploadedFile } from '../../lib/upload';
import type { AdminTrainee, Task, TaskFile } from '../../lib/types';
import { useToast } from '../../contexts/ToastContext';
import { FilePreview } from '../../components/FilePreview';
import { FormattedText } from '../../components/FormattedText';
import type { PreviewFile } from '../../components/FilePreview';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Skeleton,
  inputClass,
} from '../../components/ui';
import { FileUploader } from '../../components/FileUploader';

function nextTaskTitle(tasks: Task[]) {
  const highest = tasks.reduce((number, item) => {
    const match = item.title.match(/\bTask\s*(\d+)\b/i);
    return match ? Math.max(number, Number(match[1])) : number;
  }, 0);
  return `Task ${highest + 1}`;
}

function defaultDeadlineDate() {
  return pktDateInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString());
}

function TaskForm({
  open,
  onClose,
  task,
  trainees,
  nextTitle,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  task: Task | null;
  trainees: AdminTrainee[];
  nextTitle: string;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [existingFiles, setExistingFiles] = useState<TaskFile[]>([]);
  const [removedFileIds, setRemovedFileIds] = useState<number[]>([]);
  const [assignTo, setAssignTo] = useState<'all' | 'individual'>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [defaultPoints, setDefaultPoints] = useState('5');
  const [markAlreadySubmitted, setMarkAlreadySubmitted] = useState(false);
  const [lateSubmission, setLateSubmission] = useState(false);
  const [grade, setGrade] = useState('');
  const [pointsAwarded, setPointsAwarded] = useState('5');
  const [extraTrainees, setExtraTrainees] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title || nextTitle);
    setDescription(task?.description || '');
    setDeadlineDate(task ? pktDateInput(task.deadline) : defaultDeadlineDate());
    setExistingFiles(task?.files || []);
    setRemovedFileIds([]);
    setFiles([]);
    setAssignTo('all');
    setSelected([]);
    setDefaultPoints(String(task?.default_points ?? 5));
    setMarkAlreadySubmitted(false);
    setLateSubmission(false);
    setGrade('');
    setPointsAwarded(String(task?.default_points ?? 5));
    setExtraTrainees([]);
    setErrors({});
  }, [open, task, nextTitle]);

  const save = async (sendEmailOnPublish = false) => {
    const nextErrors: Record<string, string> = {};
    if (!title.trim()) nextErrors.title = 'Please enter a task title.';
    if (!description.trim()) nextErrors.description = 'Please enter a task description.';
    if (!deadlineDate) nextErrors.deadline = 'Please choose the deadline date.';
    if (!task && files.length === 0) nextErrors.files = 'Please attach at least one file.';
    if (task && existingFiles.length - removedFileIds.length + files.length < 1) {
      nextErrors.files = 'A task must keep at least one file.';
    }
    if (!task && assignTo === 'individual' && selected.length === 0) {
      nextErrors.trainees = 'Please select at least one trainee.';
    }
    if (!Number.isInteger(Number(defaultPoints)) || Number(defaultPoints) < 0 || Number(defaultPoints) > 5) nextErrors.points = 'Default points must be a whole number from 0 to 5.';
    if (markAlreadySubmitted && (!Number.isInteger(Number(pointsAwarded)) || Number(pointsAwarded) < 0 || Number(pointsAwarded) > 5)) nextErrors.points = 'Points assigned must be a whole number from 0 to 5.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setBusy(true);
    try {
      if (task) {
        await apiSend('/api/tasks', 'PUT', {
          id: task.id,
          title,
          description,
          deadlineDate,
          addFiles: files.map((f) => ({ file_name: f.fileName, path: f.path, mime_type: f.mimeType, size: f.size })),
          removeFileIds: removedFileIds,
          addTraineeIds: extraTrainees,
        });
        toast.push('Submitted for Admin Officer approval (0/2 approved).', 'success');
      } else {
        const created = await apiSend<{ approvalRequired: boolean }>('/api/tasks', 'POST', {
          title,
          description,
          deadlineDate,
          files: files.map((f) => ({ file_name: f.fileName, path: f.path, mime_type: f.mimeType, size: f.size })),
          assignTo,
          traineeIds: selected,
          sendEmailOnPublish: markAlreadySubmitted ? false : sendEmailOnPublish,
          markAlreadySubmitted,
          defaultPoints: Number(defaultPoints || 0),
          isLate: lateSubmission,
          grade: grade || null,
          pointsAwarded: Number(pointsAwarded || 0),
        });
        toast.push(markAlreadySubmitted ? 'Created and marked as submitted and approved.' : created.approvalRequired ? sendEmailOnPublish ? 'Created with email enabled — submitted for Admin Officer approval.' : 'Created without email — submitted for Admin Officer approval.' : sendEmailOnPublish ? 'Created and published; email sent to active trainees.' : 'Created and published immediately without email.', 'success');
      }
      await onSaved();
      onClose();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not save the task.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string, list: string[], setter: (value: string[]) => void) => {
    setter(list.includes(id) ? list.filter((v) => v !== id) : [...list, id]);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? 'Edit task' : 'New weekly task'}
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          {task ? <Button onClick={() => void save()} loading={busy}>Save changes</Button> : markAlreadySubmitted ? <Button onClick={() => void save(false)} loading={busy}>Create &amp; Mark Submitted &amp; Approved</Button> : <>
            <button type="button" onClick={() => void save(false)} disabled={busy} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#146C38] bg-white px-5 py-3 text-sm font-bold text-[#146C38] hover:bg-[#F2F9F4] disabled:opacity-50">Create</button>
            <button type="button" onClick={() => void save(true)} disabled={busy} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#146C38] px-5 py-3 text-sm font-bold text-white hover:bg-[#0f542b] disabled:opacity-50"><Mail className="h-4 w-4"/>Create &amp; Email</button>
          </>}
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Task title" required error={errors.title}>
          <input
            className={inputClass}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Week 3 — Build a landing page"
          />
        </Field>

        <Field label="Description" required error={errors.description}>
          <textarea
            className={`${inputClass} min-h-24`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Instructions for the trainees"
          />
        </Field>

        <Field
          label="Deadline date"
          required
          error={errors.deadline}
          >
          <input
            type="date"
            className={inputClass}
            value={deadlineDate}
            onChange={(event) => setDeadlineDate(event.target.value)}
          />
        </Field>

        {task ? (
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
              Current files
            </p>
            <ul className="space-y-2">
              {existingFiles.map((file) => {
                const removed = removedFileIds.includes(file.id);
                return (
                  <li
                    key={file.id}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-sm dark:border-slate-800"
                  >
                    <FileText className="h-4 w-4 text-teal-600" />
                    <span className={`min-w-0 flex-1 truncate ${removed ? 'line-through opacity-50' : ''}`}>
                      {file.file_name}
                    </span>
                    <span className="text-xs text-slate-500">{formatBytes(file.size_bytes)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setRemovedFileIds((prev) =>
                          prev.includes(file.id)
                            ? prev.filter((id) => id !== file.id)
                            : [...prev, file.id]
                        )
                      }
                      className="text-xs font-semibold text-rose-600"
                    >
                      {removed ? 'Undo' : 'Remove'}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <Field label={task ? 'Add more files' : 'Task files'} required={!task} error={errors.files}>
          <FileUploader
            upload={(file, onProgress) => uploadTaskFile(task?.id || null, file, onProgress)}
            onChange={setFiles}
            label={task ? 'Add files' : 'Add the PDF form and any extra files'}
            compact
          />
        </Field>

        {task ? (
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
              Add trainees to this task
            </p>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-800">
              {trainees
                .filter((t) => !(task.assigned_ids || []).includes(t.id))
                .map((trainee) => (
                  <label key={trainee.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-teal-600"
                      checked={extraTrainees.includes(trainee.id)}
                      onChange={() => toggle(trainee.id, extraTrainees, setExtraTrainees)}
                    />
                    {trainee.full_name}
                  </label>
                ))}
              {trainees.filter((t) => !(task.assigned_ids || []).includes(t.id)).length === 0 ? (
                <p className="px-2 py-2 text-xs text-slate-500">
                  Every trainee is already assigned.
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
              Send to <span className="text-rose-500">*</span>
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setAssignTo('all')}
                className={`rounded-xl border p-3 text-left text-sm font-semibold ${
                  assignTo === 'all'
                    ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Send to All
                <span className="mt-0.5 block text-xs font-normal text-slate-500">
                  {trainees.length} current trainee(s)
                </span>
              </button>
              <button
                type="button"
                onClick={() => setAssignTo('individual')}
                className={`rounded-xl border p-3 text-left text-sm font-semibold ${
                  assignTo === 'individual'
                    ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Send to Individual
                <span className="mt-0.5 block text-xs font-normal text-slate-500">
                  Choose specific trainees
                </span>
              </button>
            </div>

            {assignTo === 'individual' ? (
              <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-800">
                {trainees.map((trainee) => (
                  <label
                    key={trainee.id}
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-teal-600"
                      checked={selected.includes(trainee.id)}
                      onChange={() => toggle(trainee.id, selected, setSelected)}
                    />
                    {trainee.full_name}
                  </label>
                ))}
              </div>
            ) : null}
            {errors.trainees ? (
              <p className="mt-1.5 text-sm font-medium text-rose-600">{errors.trainees}</p>
            ) : null}
          </div>
        )}
        {!task ? <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
          <Field label="Default points for this task" error={errors.points} hint="Used to prefill the points award when marking this task approved.">
            <input type="number" min="0" max="5" step="1" className={inputClass} value={defaultPoints} onChange={(event) => { setDefaultPoints(event.target.value); if (markAlreadySubmitted) setPointsAwarded(event.target.value); }} />
          </Field>
          <label className="flex min-h-12 items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-[#146C38] dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#146C38]" checked={markAlreadySubmitted} onChange={(event) => { setMarkAlreadySubmitted(event.target.checked); if (event.target.checked) setPointsAwarded(defaultPoints); }} />
            <span>Already Submitted <span className="block text-xs font-normal">Mark as Submitted &amp; Approved immediately (no email or officer approval)</span></span>
          </label>
          {markAlreadySubmitted ? <div className="grid gap-3 rounded-xl bg-white p-3 dark:bg-slate-900 sm:grid-cols-3">
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-amber-500" checked={lateSubmission} onChange={(event) => setLateSubmission(event.target.checked)} />Late Submission</label>
            <Field label="Grade"><select className={inputClass} value={grade} onChange={(event) => setGrade(event.target.value)}><option value="">None</option>{['A+', 'A', 'B', 'C', 'D', 'Pass'].map((value) => <option key={value} value={value}>{value}</option>)}</select></Field>
            <Field label="Points Assigned" error={errors.points}><input type="number" min="0" max="5" step="1" className={inputClass} value={pointsAwarded} onChange={(event) => setPointsAwarded(event.target.value)} /></Field>
          </div> : null}
        </div> : null}
      </div>
    </Modal>
  );
}

export default function Tasks() {
  const toast = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [listFilter, setListFilter] = useState<'all' | 'returned'>('all');
  const [trainees, setTrainees] = useState<AdminTrainee[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewFile | null>(null);

  const openTaskFile = async (file: TaskFile) => {
    try {
      const res = await apiGet<{ url: string; file_name: string; mime_type: string }>(
        `/api/tasks?action=file-url&fileId=${file.id}`
      );
      setPreview({
        name: res.file_name,
        url: res.url,
        mime: res.mime_type,
        size: file.size_bytes,
        provider: 'supabase',
      });
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not open the file.', 'error');
    }
  };

  const load = useCallback(async () => {
    try {
      const [taskRes, traineeRes] = await Promise.all([
        apiGet<{ tasks: Task[] }>('/api/tasks'),
        apiGet<AdminTrainee[]>('/api/trainees'),
      ]);
      setTasks(taskRes.tasks);
      setTrainees(traineeRes.filter((trainee) => (trainee.enrollment_status || 'active') === 'active' && !trainee.is_deleted));
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not load tasks.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const sendTaskEmail = async (task: Task) => {
    setBusy(true);
    try {
      await apiSend('/api/approvals', 'POST', { action: 'send-email', contentType: 'task', id: task.id });
      toast.push('Email notification sent to active trainees.', 'success');
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not send task email.', 'error');
    } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiSend('/api/tasks', 'DELETE', { id: deleting.id });
      toast.push('Task deleted and leaderboard recalculated.', 'success');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not delete the task.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tasks"
        action={
          <Button
            icon={<Plus className="h-5 w-5" />}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            New task
          </Button>
        }
      />

      <div className="flex gap-2"><Button size="sm" variant={listFilter === 'all' ? 'primary' : 'secondary'} onClick={() => setListFilter('all')}>All Tasks</Button><Button size="sm" variant={listFilter === 'returned' ? 'primary' : 'secondary'} onClick={() => setListFilter('returned')}>Returned / Rejected</Button></div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : tasks.length === 0 ? (
        <Card>
          <EmptyState
            title="No tasks yet"
            description="Create the first weekly task — attach the PDF form and pick a deadline."
            action={
              <Button onClick={() => setFormOpen(true)} icon={<Plus className="h-5 w-5" />}>
                New task
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {tasks.filter((task) => listFilter === 'all' || task.approval_status === 'rejected').map((task) => {
            const assignee = task.assigned_ids?.length === 1
              ? trainees.find((trainee) => trainee.id === task.assigned_ids?.[0])
              : null;
            return (
            <Card key={task.id} className="border border-gray-200/80 p-5 dark:border-slate-700">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  {assignee ? <span className="mb-2 inline-flex rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700">{assignee.full_name}</span> : null}
                  <h2 className="break-words text-lg font-bold leading-snug text-gray-900 dark:text-slate-50 sm:text-xl">{task.title}</h2>
                  {task.approval_status ? <span className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${task.approval_status === 'rejected' ? 'bg-rose-100 text-rose-700' : task.approval_status === 'approved' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{task.approval_status === 'pending_approval' ? 'Pending approval · 0/2' : task.approval_status === 'rejected' ? 'Rejected' : 'Approved'}</span>
                  : null}
                  {task.rejection_reason ? <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><strong>Rejected By:</strong> {task.rejected_by_name || 'Admin Officer'}<br/><strong>Reason:</strong> {task.rejection_reason}</p> : null}
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <CalendarDays className="h-3.5 w-3.5" />
                    Deadline · {formatDate(task.deadline)}
                  </span>
                  {task.description ? (
                    <div className="mt-3 mb-3 rounded-xl border border-[#146C38]/35 bg-[#F2F9F4] p-3.5 sm:p-4 text-sm text-gray-800 leading-relaxed whitespace-pre-line break-words dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-slate-200">
                      <FormattedText>{task.description}</FormattedText>
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <Users className="h-3.5 w-3.5" />
                      {task.assigned_count || 0} assigned
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {task.submission_count || 0} submissions
                    </span>
                    {(task.pending_review_count || 0) > 0 ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                        {task.pending_review_count} pending review
                      </span>
                    ) : null}
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                      {task.approved_count || 0} approved
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {task.approval_status === 'approved' && !task.email_sent_at ? <Button size="sm" variant="secondary" icon={<Mail className="h-4 w-4" />} disabled={busy} onClick={() => void sendTaskEmail(task)}>Send Email</Button> : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<ListChecks className="h-4 w-4" />}
                    to={`/admin/tasks/${task.id}`}
                  >
                    Status
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Pencil className="h-4 w-4" />}
                    onClick={() => {
                      setEditing(task);
                      setFormOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="h-4 w-4" />}
                    onClick={() => setDeleting(task)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">
                {task.files.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => void openTaskFile(file)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 hover:border-teal-400 dark:border-slate-700"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {file.file_name}
                  </button>
                ))}
              </div>
            </Card>
            );
          })}
        </div>
      )}

      <TaskForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        task={editing}
        trainees={trainees}
        nextTitle={nextTaskTitle(tasks)}
        onSaved={load}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this task?"
        message={
          <>
            <p>
              <strong>All data of this task will be deleted</strong> — including every submission,
              grade and the points earned from it. The leaderboard will be recalculated.
            </p>
            <p className="mt-2">This cannot be undone.</p>
          </>
        }
        confirmLabel="Delete task"
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />

      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
