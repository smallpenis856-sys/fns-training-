import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  CheckCircle2,
  AlertCircle,
  Users,
  Filter,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import { parseSpreadsheet } from '../../lib/export';
import type { AdminTrainee } from '../../lib/types';
import { useToast } from '../../contexts/ToastContext';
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

function randomPassword() {
  const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function loginMessage(trainee: { full_name: string; username: string; password: string }) {
  const url = window.location.origin;
  return `Hi ${trainee.full_name} 👋\nYour internship account is ready.\n\nUsername: ${trainee.username}\nPassword: ${trainee.password}\n\nSign in here: ${url}\n\nPlease keep these details private.`;
}

function TraineeForm({
  open,
  onClose,
  trainee,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  trainee: AdminTrainee | null;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [batch, setBatch] = useState('');
  const [department, setDepartment] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setFullName(trainee?.full_name || '');
    setEmail(trainee?.real_email || '');
    setRollNumber(trainee?.roll_number || '');
    setBatch(trainee?.batch || '');
    setDepartment(trainee?.department || '');
    setUsername(trainee?.username || '');
    setPassword(trainee ? '' : randomPassword());
    setShowPassword(false);
    setErrors({});
  }, [open, trainee]);

  const save = async () => {
    const next: Record<string, string> = {};
    if (!fullName.trim()) next.fullName = 'Please enter the trainee name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) next.email = 'Please enter a valid email address.';
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username.trim().toLowerCase())) {
      next.username = 'Use 3-32 letters, numbers, dot, dash or underscore.';
    }
    if (!trainee && password.trim().length < 6) next.password = 'Password must be at least 6 characters.';
    if (trainee && password.trim() && password.trim().length < 6) {
      next.password = 'Password must be at least 6 characters.';
    }
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setBusy(true);
    try {
      if (trainee) {
        await apiSend('/api/trainees', 'PUT', {
          id: trainee.id,
          full_name: fullName,
          real_email: email,
          roll_number: rollNumber,
          batch,
          department,
          username,
          password: password.trim() || undefined,
        });
        toast.push('Trainee updated.', 'success');
      } else {
        await apiSend('/api/trainees', 'POST', {
          full_name: fullName,
          real_email: email,
          roll_number: rollNumber,
          batch,
          department,
          username,
          password,
        });
        toast.push('Trainee account created.', 'success');
      }
      await onSaved();
      onClose();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not save.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const copyDetails = async () => {
    try {
      await navigator.clipboard.writeText(
        loginMessage({ full_name: fullName, username, password })
      );
      toast.push('Login details copied — paste them into WhatsApp.', 'success');
    } catch {
      toast.push('Could not copy. Please copy the details manually.', 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={trainee ? 'Edit trainee' : 'Create trainee account'}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy}>
            {trainee ? 'Save changes' : 'Create account'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Full name" required error={errors.fullName}>
          <input className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Ali Khan" />
        </Field>
        <Field
          label="Email (for notifications only)"
          required
          error={errors.email}
          hint="Passwords are never emailed. Share login details on WhatsApp."
        >
          <input className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ali@example.com" />
        </Field>
        <Field label="Roll Number">
          <input className={inputClass} value={rollNumber} onChange={(event) => setRollNumber(event.target.value)} placeholder="e.g. FNS-024" />
        </Field>
        <Field label="Batch / Section">
          <input className={inputClass} value={batch} onChange={(event) => setBatch(event.target.value)} placeholder="e.g. Batch 2026 · Section A" />
        </Field>
        <Field label="Department">
          <input className={inputClass} value={department} onChange={(event) => setDepartment(event.target.value)} placeholder="e.g. Computer Science" />
        </Field>
        <Field label="Username" required error={errors.username} hint="The trainee signs in with this username.">
          <input
            className={inputClass}
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            placeholder="ali"
            autoCapitalize="none"
            spellCheck={false}
          />
        </Field>
        <Field
          label={trainee ? 'New password (leave blank to keep current)' : 'Password'}
          required={!trainee}
          error={errors.password}
        >
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                className={`${inputClass} pr-12`}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={trainee ? 'Unchanged' : 'At least 6 characters'}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400"
                aria-label="Toggle password"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <Button
              type="button"
              variant="secondary"
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={() => setPassword(randomPassword())}
            >
              Generate
            </Button>
          </div>
        </Field>

        {!trainee ? (
          <Button
            type="button"
            variant="secondary"
            block
            icon={<Copy className="h-4 w-4" />}
            onClick={copyDetails}
            disabled={!fullName || !username || !password}
          >
            Copy login details
          </Button>
        ) : null}
      </div>
    </Modal>
  );
}

interface BulkResult {
  created: { id: string; full_name: string; username: string; password: string }[];
  errors: { row: string; name: string; reason: string }[];
}

interface PastTaskRow {
  id: number;
  title: string;
  description: string | null;
  deadline: string;
  default_points?: number;
  task_points?: number | null;
  submission: { status: string; submitted_at: string; reviewed_at?: string | null; is_late?: boolean; grade?: string | null; is_historical?: boolean; historical_label: string | null; awarded_points: number; points_awarded?: number; points_is_custom?: boolean } | null;
}

function PastTasksModal({ trainee, onClose, onSaved }: { trainee: AdminTrainee | null; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const { push } = useToast();
  const [tab, setTab] = useState<'existing' | 'quick'>('existing');
  const [tasks, setTasks] = useState<PastTaskRow[]>([]);
  const [assignedTasks, setAssignedTasks] = useState<PastTaskRow[]>([]);
  const [gradingTaskId, setGradingTaskId] = useState<number | null>(null);
  const [gradeLate, setGradeLate] = useState(false);
  const [gradeValue, setGradeValue] = useState('');
  const [gradePoints, setGradePoints] = useState('0');
  const [selected, setSelected] = useState<number[]>([]);
  const [completionDate, setCompletionDate] = useState('');
  const [completionLabel, setCompletionLabel] = useState('');
  const [points, setPoints] = useState('0');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const traineeId = trainee?.id;

  const loadPastTasks = useCallback(async () => {
    if (!traineeId) return;
    const result = await apiGet<{ tasks: PastTaskRow[]; assigned_tasks: PastTaskRow[] }>(`/api/trainees?action=past-tasks&traineeId=${encodeURIComponent(traineeId)}`);
    setTasks(result.tasks || []);
    setAssignedTasks(result.assigned_tasks || []);
    setLoading(false);
  }, [traineeId]);

  useEffect(() => {
    let active = true;
    void loadPastTasks().catch((error) => { if (active) push(error instanceof Error ? error.message : 'Could not load tasks.', 'error'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadPastTasks, push]);

  const saveGrade = async (task: PastTaskRow) => {
    if (!trainee) return;
    setBusy(true);
    try {
      await apiSend('/api/trainees?action=task-grade', 'POST', { traineeId: trainee.id, taskId: task.id, isLate: gradeLate, grade: gradeValue || null, pointsAwarded: Number(gradePoints || 0) });
      push(`Approved and graded “${task.title}”.`, 'success');
      setGradingTaskId(null);
      await loadPastTasks();
      await onSaved();
    } catch (error) {
      push(error instanceof Error ? error.message : 'Could not approve and grade this task.', 'error');
    } finally { setBusy(false); }
  };

  const startGrade = (task: PastTaskRow) => {
    setGradingTaskId(task.id);
    setGradeLate(Boolean(task.submission?.is_late));
    setGradeValue(task.submission?.grade || '');
    setGradePoints(String(task.submission?.points_is_custom ? task.submission.points_awarded ?? 0 : task.default_points ?? 5));
  };

  const save = async () => {
    if (!trainee) return;
    setBusy(true);
    try {
      const result = await apiSend<{ recorded: string[]; skipped: string[] }>('/api/trainees?action=past-tasks', 'POST', {
        traineeId: trainee.id,
        mode: tab,
        taskIds: selected,
        title,
        description,
        completionDate,
        completionLabel,
        points: Number(points || 0),
      });
      push(`${result.recorded.length} past task(s) recorded${result.skipped.length ? `; ${result.skipped.length} already recorded` : ''}.`, 'success');
      await onSaved();
      onClose();
    } catch (error) {
      push(error instanceof Error ? error.message : 'Could not record past tasks.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return <Modal open={Boolean(trainee)} onClose={onClose} title={`Log Previous / Past Tasks${trainee ? ` · ${trainee.full_name}` : ''}`} size="lg" footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy} disabled={tab === 'existing' ? selected.length === 0 : !title.trim()}>{tab === 'existing' ? 'Mark as Submitted' : 'Save as Submitted'}</Button></div>}>
    <div className="space-y-4">
      <div className="flex gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
        <button type="button" className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold ${tab === 'existing' ? 'bg-white text-slate-900 shadow dark:bg-slate-800 dark:text-white' : 'text-slate-500'}`} onClick={() => setTab('existing')}>Select Existing Tasks</button>
        <button type="button" className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold ${tab === 'quick' ? 'bg-white text-slate-900 shadow dark:bg-slate-800 dark:text-white' : 'text-slate-500'}`} onClick={() => setTab('quick')}>Quick-Add Past Task</button>
      </div>
      {assignedTasks.length ? <div className="space-y-2 rounded-xl border border-emerald-200 p-3 dark:border-emerald-900/60"><h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Assigned tasks · approve and grade</h3><div className="max-h-64 space-y-2 overflow-y-auto">{assignedTasks.map((task) => {
        const submission = task.submission;
        const statusLabel = submission?.status === 'approved' ? 'Approved' : submission?.status === 'submitted' ? 'Submitted' : submission?.status === 'rejected' ? 'Rejected' : 'Pending';
        return <div key={task.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 font-semibold">{task.title}</span><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusLabel === 'Approved' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{statusLabel}</span>{submission?.is_late ? <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-800">Late</span> : null}{submission?.grade ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold">Grade: {submission.grade}</span> : null}{task.task_points !== null && task.task_points !== undefined ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-bold text-emerald-800">{task.task_points} pts</span> : null}<Button size="sm" variant="secondary" onClick={() => startGrade(task)}>Approve / Grade</Button></div><p className="mt-1 text-xs text-slate-500">Due {formatDate(task.deadline)}</p>{gradingTaskId === task.id ? <div className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-900 sm:grid-cols-4"><label className="flex min-h-10 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-amber-500" checked={gradeLate} onChange={(event) => setGradeLate(event.target.checked)} />Late Submission</label><Field label="Grade"><select className={inputClass} value={gradeValue} onChange={(event) => setGradeValue(event.target.value)}><option value="">None</option>{['A+', 'A', 'B', 'C', 'D', 'Pass'].map((value) => <option key={value} value={value}>{value}</option>)}</select></Field><Field label="Points Assigned"><input type="number" min="0" max="5" step="1" className={inputClass} value={gradePoints} onChange={(event) => setGradePoints(event.target.value)} /></Field><div className="flex items-end gap-2"><Button size="sm" loading={busy} onClick={() => void saveGrade(task)}>Approve &amp; Save</Button><Button size="sm" variant="secondary" disabled={busy} onClick={() => setGradingTaskId(null)}>Cancel</Button></div></div> : null}</div>;
      })}</div></div> : null}
      {tab === 'existing' ? <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-800">
        {loading ? <p className="p-3 text-sm text-slate-500">Loading tasks…</p> : tasks.length ? tasks.map((task) => <label key={task.id} className={`flex items-start gap-3 rounded-lg p-3 ${task.submission ? 'bg-emerald-50/70 dark:bg-emerald-950/20' : 'hover:bg-slate-50 dark:hover:bg-slate-900'}`}>
          <input type="checkbox" className="mt-1" disabled={Boolean(task.submission)} checked={task.submission ? true : selected.includes(task.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, task.id] : current.filter((id) => id !== task.id))} />
          <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-800 dark:text-slate-100">{task.title}</span><span className="text-xs text-slate-500">Due {formatDate(task.deadline)}</span></span>
          {task.submission ? <span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">Already submitted</span> : null}
        </label>) : <p className="p-3 text-sm text-slate-500">No existing tasks yet. Use Quick-Add for past work.</p>}
      </div> : <div className="space-y-3">
        <Field label="Past task title" required><input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Week 1 — Introduction assignment" /></Field>
        <Field label="Description (optional)"><textarea className={inputClass} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Details about the historical assignment" /></Field>
      </div>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Completion date (optional)"><input className={inputClass} type="date" value={completionDate} onChange={(event) => setCompletionDate(event.target.value)} /></Field>
        <Field label="Week / label (optional)"><input className={inputClass} value={completionLabel} onChange={(event) => setCompletionLabel(event.target.value)} placeholder="Week 1" /></Field>
        <Field label="Awarded points"><input className={inputClass} type="number" min="0" max="5" step="1" value={points} onChange={(event) => setPoints(event.target.value)} /></Field>
      </div>
      <p className="text-xs text-slate-500">Logged directly as completed historical work; no notification email or officer approval is triggered.</p>
    </div>
  </Modal>;
}

function BulkModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BulkResult | null>(null);
  const [parseError, setParseError] = useState('');

  useEffect(() => {
    if (!open) return;
    setRows([]);
    setFileName('');
    setResult(null);
    setParseError('');
  }, [open]);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setParseError('');
    try {
      const parsed = await parseSpreadsheet(file);
      const mapped = parsed
        .map((row) => ({
          name: row.name || row['full name'] || row.full_name || '',
          email: row.email || row['e-mail'] || '',
          username: row.username || row.user || '',
          password: row.password || '',
          roll_number: row.roll_number || row['roll number'] || row.roll_no || row['roll no'] || row['registration number'] || '',
          batch: row.batch || row.section || row['batch / section'] || row.batch_section || '',
          department: row.department || '',
        }))
        .filter((row) => row.name || row.username || row.email);
      if (mapped.length === 0) {
        setParseError('No rows found. The file needs columns named name, email, username, password.');
        return;
      }
      setRows(mapped);
      setFileName(file.name);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Could not read the file.');
    }
  };

  const downloadTemplate = () => {
    const csv = 'name,email,username,password,roll_number,batch,department\nAli Khan,ali@example.com,ali,,FNS-024,Batch 2026,Computer Science\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'trainee-import-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const res = await apiSend<BulkResult>('/api/trainees?action=bulk', 'POST', { rows });
      setResult(res);
      if (res.created.length > 0) {
        toast.push(`${res.created.length} trainee account(s) created.`, 'success');
        await onSaved();
      }
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Bulk create failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const copyAll = async () => {
    if (!result) return;
    const text = result.created
      .map((t) => loginMessage({ full_name: t.full_name, username: t.username, password: t.password }))
      .join('\n\n———\n\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.push('All login details copied.', 'success');
    } catch {
      toast.push('Could not copy. Please copy them manually.', 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Bulk create trainees"
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {!result ? (
            <Button onClick={submit} loading={busy} disabled={rows.length === 0}>
              Create {rows.length} account(s)
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-950/40">
          <p className="font-semibold text-slate-800 dark:text-slate-100">
            Upload an Excel or CSV file with these columns:
          </p>
          <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300">
            name, email, username, password, roll_number, batch, department
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Roll number and batch/section are imported too. Passwords may be blank (they will be generated); invalid rows are skipped.
          </p>
          <Button className="mt-3" variant="secondary" size="sm" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={downloadTemplate}>
            Download CSV template
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
          <Button
            className="mt-3"
            variant="secondary"
            size="sm"
            icon={<Upload className="h-4 w-4" />}
            onClick={() => inputRef.current?.click()}
          >
            Choose file
          </Button>
          {fileName ? <span className="ml-3 text-xs text-slate-500">{fileName}</span> : null}
          {parseError ? (
            <p className="mt-2 text-sm font-medium text-rose-600">{parseError}</p>
          ) : null}
        </div>

        {!result && rows.length > 0 ? (
          <div className="max-h-60 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Username</th>
                  <th className="px-3 py-2">Password</th>
                  <th className="px-3 py-2">Roll number</th>
                  <th className="px-3 py-2">Batch / section</th>
                  <th className="px-3 py-2">Department</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((row, index) => (
                  <tr key={index}>
                    <td className="px-3 py-2">{row.name || '—'}</td>
                    <td className="px-3 py-2">{row.email || '—'}</td>
                    <td className="px-3 py-2">{row.username || '—'}</td>
                    <td className="px-3 py-2">{row.password || '(generated)'}</td>
                    <td className="px-3 py-2">{row.roll_number || '—'}</td>
                    <td className="px-3 py-2">{row.batch || '—'}</td>
                    <td className="px-3 py-2">{row.department || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {result ? (
          <div className="space-y-4">
            {result.created.length > 0 ? (
              <div>
                <div className="mb-2 flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-5 w-5" />
                  <p className="text-sm font-bold">{result.created.length} account(s) created</p>
                  <Button
                    className="ml-auto"
                    size="sm"
                    variant="secondary"
                    icon={<Copy className="h-4 w-4" />}
                    onClick={copyAll}
                  >
                    Copy all login details
                  </Button>
                </div>
                <ul className="max-h-48 space-y-1 overflow-auto rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
                  {result.created.map((t) => (
                    <li key={t.id} className="flex flex-wrap gap-2">
                      <span className="font-semibold">{t.full_name}</span>
                      <span className="font-mono text-slate-500">{t.username}</span>
                      <span className="font-mono text-teal-700 dark:text-teal-300">{t.password}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {result.errors.length > 0 ? (
              <div>
                <div className="mb-2 flex items-center gap-2 text-rose-700 dark:text-rose-400">
                  <AlertCircle className="h-5 w-5" />
                  <p className="text-sm font-bold">{result.errors.length} row(s) could not be created</p>
                </div>
                <ul className="max-h-48 space-y-1 overflow-auto rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-sm dark:border-rose-900/60 dark:bg-rose-950/30">
                  {result.errors.map((err, index) => (
                    <li key={index}>
                      <span className="font-semibold">{err.row}</span>
                      {err.name ? ` (${err.name})` : ''}: {err.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

type WeeklyPointEntry = { trainee_id: string; full_name: string; username: string; task_points: number; session_points: number };

function getMondayForDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  const weekday = date.getDay();
  date.setDate(date.getDate() - ((weekday + 6) % 7));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function todayMonday() {
  const today = new Date();
  return getMondayForDate(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`);
}

function WeeklyPointsModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const toast = useToast();
  const [weekStart, setWeekStart] = useState(todayMonday);
  const [entries, setEntries] = useState<WeeklyPointEntry[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadWeek = useCallback(async () => {
    setLoadingRows(true);
    try {
      const result = await apiGet<{ entries: WeeklyPointEntry[] }>(`/api/trainees?action=weekly-points&weekStart=${weekStart}`);
      setEntries(result.entries);
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not load weekly points.', 'error');
      setEntries([]);
    } finally { setLoadingRows(false); }
  }, [toast, weekStart]);

  useEffect(() => { if (open) void loadWeek(); }, [open, loadWeek]);

  const updateEntry = (id: string, key: 'task_points' | 'session_points', value: string) => {
    const score = value === '' ? 0 : Number(value);
    setEntries((current) => current.map((entry) => entry.trainee_id === id ? { ...entry, [key]: score } : entry));
  };

  const save = async () => {
    if (!entries.length) return;
    if (entries.some((entry) => !Number.isInteger(entry.task_points) || entry.task_points < 0 || entry.task_points > 10 || !Number.isInteger(entry.session_points) || entry.session_points < 0 || entry.session_points > 5)) {
      toast.push('Task points must be 0–10 and Session points 0–5.', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await apiSend<{ saved: number }>('/api/trainees?action=weekly-points', 'POST', { week_start: weekStart, entries });
      toast.push(`Saved weekly points for ${result.saved} trainees.`, 'success');
      await onSaved();
      onClose();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not save weekly points.', 'error');
    } finally { setBusy(false); }
  };

  return <Modal open={open} onClose={onClose} title="Bulk weekly points" size="lg" footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={loadingRows || entries.length === 0} onClick={() => void save()}>Save weekly scores</Button></div>}>
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
        Scores are per trainee and week. Saving replaces the Task and Session category totals for this week (not added on top): Task 0–10, Session 0–5. Other weeks and Event/Speaking points stay unchanged.
      </div>
      <Field label="Week starts (Monday)"><input type="date" className={inputClass} value={weekStart} onChange={(event) => { if (event.target.value) setWeekStart(getMondayForDate(event.target.value)); }} /></Field>
      {loadingRows ? <Skeleton className="h-40" /> : entries.length === 0 ? <p className="rounded-xl border border-slate-200 p-5 text-center text-sm text-slate-500">No active trainees found.</p> : <div className="max-h-[55vh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-900"><tr><th className="px-3 py-2">Trainee</th><th className="px-3 py-2">Task / 10</th><th className="px-3 py-2">Session / 5</th></tr></thead>
          <tbody>{entries.map((entry) => <tr key={entry.trainee_id} className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-2"><span className="font-semibold">{entry.full_name}</span><span className="ml-2 text-xs text-slate-400">@{entry.username}</span></td><td className="px-3 py-2"><input aria-label={`Task points for ${entry.full_name}`} className={`${inputClass} w-24`} type="number" min="0" max="10" step="1" value={entry.task_points} onChange={(event) => updateEntry(entry.trainee_id, 'task_points', event.target.value)} /></td><td className="px-3 py-2"><input aria-label={`Session points for ${entry.full_name}`} className={`${inputClass} w-24`} type="number" min="0" max="5" step="1" value={entry.session_points} onChange={(event) => updateEntry(entry.trainee_id, 'session_points', event.target.value)} /></td></tr>)}</tbody>
        </table>
      </div>}
    </div>
  </Modal>;
}

export default function Trainees() {
  const toast = useToast();
  const [trainees, setTrainees] = useState<AdminTrainee[]>([]);
  const [query, setQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [weeklyPointsOpen, setWeeklyPointsOpen] = useState(false);
  const [editing, setEditing] = useState<AdminTrainee | null>(null);
  const [deleting, setDeleting] = useState<AdminTrainee | null>(null);
  const [pastTaskTrainee, setPastTaskTrainee] = useState<AdminTrainee | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setTrainees(await apiGet<AdminTrainee[]>('/api/trainees?include_removed=true'));
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not load trainees.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredTrainees = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trainees.filter((trainee) => {
      const matchesQuery =
        !q ||
        trainee.full_name.toLowerCase().includes(q) ||
        trainee.username.toLowerCase().includes(q) ||
        trainee.real_email.toLowerCase().includes(q) ||
        (trainee.roll_number || '').toLowerCase().includes(q) ||
        (trainee.batch || '').toLowerCase().includes(q);
      const activity = trainee.stats.approved + trainee.stats.submitted + trainee.stats.rejected;
      const matchesActivity =
        activityFilter === 'all' ||
        (activityFilter === 'awaiting' && trainee.stats.submitted > 0) ||
        (activityFilter === 'progress' && activity > 0);
      return matchesQuery && matchesActivity;
    });
  }, [activityFilter, query, trainees]);

  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filteredTrainees.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleTrainees = filteredTrainees.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const firstVisible = filteredTrainees.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const lastVisible = Math.min(currentPage * pageSize, filteredTrainees.length);
  const pageStart = Math.max(1, Math.min(currentPage - 2, pageCount - 4));
  const pageNumbers = Array.from({ length: Math.min(5, pageCount) }, (_, index) => pageStart + index);
  const needingFollowUp = useMemo(() => trainees.filter((trainee) => !trainee.is_deleted && (trainee.enrollment_status || 'active') === 'active' && trainee.stats.approved + trainee.stats.submitted + trainee.stats.rejected === 0), [trainees]);

  const summary = useMemo(() => {
    const active = trainees.filter((trainee) => !trainee.is_deleted);
    const inactive = active.filter(
      (trainee) =>
        trainee.stats.approved + trainee.stats.submitted + trainee.stats.rejected === 0
    );
    return {
      total: active.length,
      withProgress: active.length - inactive.length,
      awaitingReview: active.reduce((sum, trainee) => sum + trainee.stats.submitted, 0),
      inactive: inactive.length,
      removed: trainees.length - active.length,
    };
  }, [trainees]);

  const changeStatus = async (trainee: AdminTrainee, enrollment_status: 'active' | 'left' | 'removed') => {
    try {
      await apiSend('/api/trainees', 'PUT', { id: trainee.id, enrollment_status });
      toast.push(`${trainee.full_name} marked ${enrollment_status}.`, 'success');
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not update trainee status.', 'error');
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiSend('/api/trainees', 'DELETE', { id: deleting.id });
      toast.push('Trainee removed. Past work stays in your reports.', 'success');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not delete.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Trainee Management"
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setWeeklyPointsOpen(true)}>Bulk weekly points</Button>
            <Button
              variant="secondary"
              icon={<FileSpreadsheet className="h-5 w-5" />}
              onClick={() => setBulkOpen(true)}
            >
              Bulk import
            </Button>
            <Button
              icon={<Plus className="h-5 w-5" />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              Add New Trainee
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          <>
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </>
        ) : (
          [
            { label: 'Active accounts', value: summary.total, note: 'Not removed', Icon: Users, tone: 'bg-violet-100 text-violet-600' },
            { label: 'With progress', value: summary.withProgress, note: 'Learning activity recorded', Icon: CheckCircle2, tone: 'bg-emerald-100 text-emerald-700' },
            { label: 'Awaiting review', value: summary.awaitingReview, note: 'Submissions to review', Icon: AlertCircle, tone: 'bg-amber-100 text-amber-700' },
            { label: 'Removed', value: summary.removed, note: 'Login access removed', Icon: Trash2, tone: 'bg-rose-100 text-rose-700' },
          ].map(({ label, value, note, Icon, tone }) => (
            <Card key={label} className="flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-50">{value.toLocaleString()}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{note}</p>
              </div>
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
            </Card>
          ))
        )}
      </div>

      <Card className="p-5">
        <h2 className="mb-3 text-base font-extrabold">Trainees Needing Follow-Up</h2>
        {needingFollowUp.length ? <ul className="space-y-2">{needingFollowUp.map((trainee) => <li key={trainee.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/30"><span><span className="font-semibold">{trainee.full_name} <span className="text-slate-500">@{trainee.username}</span></span><span className="ml-2 text-amber-800 dark:text-amber-300">No learning activity recorded</span></span><Button size="sm" variant="secondary" onClick={() => { setEditing(trainee); setFormOpen(true); }}>Review trainee</Button></li>)}</ul> : <p className="text-sm text-slate-500">No trainees currently need follow-up.</p>}
      </Card>

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className={`${inputClass} pl-10`}
                placeholder="Search by name, email or username..."
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            <label className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
              <Filter className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="sr-only">Filter trainees by activity</span>
              <select
                className="min-w-36 bg-transparent text-sm font-semibold text-slate-700 outline-none dark:text-slate-200"
                value={activityFilter}
                onChange={(event) => {
                  const value = event.target.value;
                  setActivityFilter(value);
                  if (value === 'all') setQuery('');
                  setPage(1);
                }}
              >
                <option value="all">All trainees</option>
                <option value="awaiting">Awaiting review</option>
                <option value="progress">With progress</option>
              </select>
            </label>
          </div>

        </div>

        {loading ? (
          <Skeleton className="m-4 h-64" />
        ) : filteredTrainees.length === 0 ? (
          <EmptyState
            title={trainees.length === 0 ? 'No trainees yet' : 'No trainees match these filters'}
            description={trainees.length === 0 ? 'Add a trainee or import a spreadsheet to get started.' : 'Try a different search or activity filter.'}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Trainee</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Roll number</th>
                    <th className="px-4 py-3">Batch / section</th>
                    <th className="px-4 py-3">Progress</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleTrainees.map((trainee) => (
                    <tr key={trainee.id} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-extrabold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200" aria-hidden="true">
                            {trainee.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-bold text-slate-900 dark:text-slate-50">{trainee.full_name}</p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {trainee.is_deleted ? 'Login access removed' : `@${trainee.username}`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{trainee.real_email || '—'}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{trainee.roll_number || '—'}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{trainee.batch || '—'}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">Completed tasks: {trainee.stats.approved}</span>
                        <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-200">Total: {trainee.stats.total_points} pts · Tasks {trainee.stats.task_points} · Events {trainee.stats.event_points} · Sessions {trainee.stats.session_points} · Speaking {trainee.stats.speaking_topic_points}</p>
                        <p className="mt-1 text-xs text-slate-500">{trainee.stats.submitted} awaiting · {trainee.stats.rejected} returned</p>
                      </td>
                      <td className="px-4 py-3">
                        <select aria-label={`Enrollment status for ${trainee.full_name}`} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" value={trainee.enrollment_status || (trainee.is_deleted ? 'removed' : 'active')} onChange={(event) => void changeStatus(trainee, event.target.value as 'active' | 'left' | 'removed')}>
                          <option value="active">Active</option><option value="left">Left</option><option value="removed">Removed</option>
                        </select>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{formatDateTime(trainee.created_at)}</td>
                      <td className="px-4 py-3">
                        {trainee.is_deleted ? (
                          <span className="block text-right text-xs text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-wrap justify-end gap-1">
                            <button
                              type="button"
                              title="Log previous tasks"
                              aria-label={`Log previous tasks for ${trainee.full_name}`}
                              onClick={() => setPastTaskTrainee(trainee)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                            >
                              <Plus className="h-4 w-4" />
                              <span className="hidden xl:inline">Log Previous Tasks</span>
                            </button>
                            <button
                              type="button"
                              title="Edit trainee"
                              aria-label={`Edit ${trainee.full_name}`}
                              onClick={() => {
                                setEditing(trainee);
                                setFormOpen(true);
                              }}
                              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title="Delete trainee"
                              aria-label={`Delete ${trainee.full_name}`}
                              onClick={() => setDeleting(trainee)}
                              className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950 dark:hover:text-rose-300"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Showing {firstVisible}–{lastVisible} of {filteredTrainees.length} trainees
              </p>
              <nav className="flex items-center justify-end gap-1" aria-label="Trainee pages">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={currentPage === 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {pageNumbers.map((number) => (
                  <button
                    key={number}
                    type="button"
                    aria-current={currentPage === number ? 'page' : undefined}
                    onClick={() => setPage(number)}
                    className={`h-9 min-w-9 rounded-lg px-2 text-xs font-bold ${currentPage === number ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}
                  >
                    {number}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={currentPage === pageCount}
                  onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            </div>
          </>
        )}
      </Card>

      <TraineeForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        trainee={editing}
        onSaved={load}
      />

      <BulkModal open={bulkOpen} onClose={() => setBulkOpen(false)} onSaved={load} />
      <WeeklyPointsModal open={weeklyPointsOpen} onClose={() => setWeeklyPointsOpen(false)} onSaved={load} />
      <PastTasksModal key={pastTaskTrainee?.id || 'closed'} trainee={pastTaskTrainee} onClose={() => setPastTaskTrainee(null)} onSaved={load} />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this trainee?"
        message={
          <>
            <p>
              <strong>{deleting?.full_name}</strong> will lose access immediately: the login
              account and the leaderboard entry are removed.
            </p>
            <p className="mt-2">
              Their past submissions, grades, attendance and points stay in your reports and
              exports.
            </p>
            <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
              For a safety copy, <a href="/admin/settings?tab=export" className="font-bold underline">download an Excel export</a> before confirming.
            </p>
          </>
        }
        confirmLabel="Delete trainee"
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
