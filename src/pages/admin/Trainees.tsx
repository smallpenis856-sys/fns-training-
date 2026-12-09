import { useCallback, useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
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
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setFullName(trainee?.full_name || '');
    setEmail(trainee?.real_email || '');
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
          username,
          password: password.trim() || undefined,
        });
        toast.push('Trainee updated.', 'success');
      } else {
        await apiSend('/api/trainees', 'POST', {
          full_name: fullName,
          real_email: email,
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
            name, email, username, password
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Blank passwords are generated automatically. Bad rows are reported and skipped.
          </p>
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
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Username</th>
                  <th className="px-3 py-2">Password</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((row, index) => (
                  <tr key={index}>
                    <td className="px-3 py-2">{row.name || '—'}</td>
                    <td className="px-3 py-2">{row.email || '—'}</td>
                    <td className="px-3 py-2">{row.username || '—'}</td>
                    <td className="px-3 py-2">{row.password || '(generated)'}</td>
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

export default function Trainees() {
  const toast = useToast();
  const [trainees, setTrainees] = useState<AdminTrainee[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editing, setEditing] = useState<AdminTrainee | null>(null);
  const [deleting, setDeleting] = useState<AdminTrainee | null>(null);
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setTrainees(await apiGet<AdminTrainee[]>(`/api/trainees?q=${encodeURIComponent(query)}`));
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not load trainees.', 'error');
    } finally {
      setLoading(false);
    }
  }, [query, toast]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(id);
  }, [load]);

  const reveal = async (trainee: AdminTrainee) => {
    if (revealed[trainee.id]) {
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[trainee.id];
        return next;
      });
      return;
    }
    try {
      const res = await apiGet<{ password: string }>(
        `/api/trainees?action=password&id=${trainee.id}`
      );
      setRevealed((prev) => ({ ...prev, [trainee.id]: res.password || 'Not available' }));
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not show the password.', 'error');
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
        title="Trainees"
        subtitle="Create, edit and remove trainee accounts. There is no public sign-up."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={<FileSpreadsheet className="h-5 w-5" />}
              onClick={() => setBulkOpen(true)}
            >
              Bulk create
            </Button>
            <Button
              icon={<Plus className="h-5 w-5" />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              New trainee
            </Button>
          </div>
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className={`${inputClass} pl-10`}
          placeholder="Search by name"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {loading ? (
        <Skeleton className="h-64" />
      ) : trainees.length === 0 ? (
        <Card>
          <EmptyState
            title="No trainees found"
            description="Create a trainee account or import a spreadsheet."
          />
        </Card>
      ) : (
        <div className="grid gap-3">
          {trainees.map((trainee) => (
            <Card key={trainee.id} className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                    {trainee.full_name}
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    <span className="font-mono">{trainee.username}</span> · {trainee.real_email}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-teal-900 dark:bg-teal-950 dark:text-teal-200">
                      {trainee.points} points
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {trainee.stats.approved} approved
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {trainee.stats.submitted} waiting
                    </span>
                    {revealed[trainee.id] ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                        {revealed[trainee.id]}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={revealed[trainee.id] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    onClick={() => void reveal(trainee)}
                  >
                    {revealed[trainee.id] ? 'Hide' : 'Show'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Pencil className="h-4 w-4" />}
                    onClick={() => {
                      setEditing(trainee);
                      setFormOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="h-4 w-4" />}
                    onClick={() => setDeleting(trainee)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <TraineeForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        trainee={editing}
        onSaved={load}
      />

      <BulkModal open={bulkOpen} onClose={() => setBulkOpen(false)} onSaved={load} />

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
