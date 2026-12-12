import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  HardDrive,
  Mail,
  RefreshCw,
  Trash2,
  Cloud,
  ExternalLink,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import { downloadStorageZip, downloadWorkbook, workbookToBase64 } from '../../lib/export';
import type { Sheet } from '../../lib/export';
import { formatBytes, formatDateTime } from '../../lib/format';
import type { EmailLogRow } from '../../lib/types';
import { WhatsAppIcon } from '../../components/WhatsAppIcon';
import { useToast } from '../../contexts/ToastContext';
import {
  Button,
  Card,
  ConfirmDialog,
  Field,
  Modal,
  PageHeader,
  Skeleton,
  inputClass,
} from '../../components/ui';

interface SettingsResponse {
  settings: {
    program_name: string;
    batch_name: string;
    admin_email: string;
    admin_whatsapp: string;
    admin_name: string;
  };
  smtpConfigured: boolean;
  reminderHour: number;
  drive: {
    clientConfigured: boolean;
    connected: boolean;
    connectedEmail: string;
    rootFolderId: string;
    sharedDriveId: string;
  };
}

interface StorageResponse {
  storage: {
    supabase_bytes: number;
    task_bytes: number;
    submission_bytes: number;
    supabase_limit: number;
    db_bytes_estimate: number;
    db_limit: number;
    file_count: number;
    drive_bytes: number;
  };
  by_task: { task_id: number; title: string; bytes: number }[];
  by_trainee: { trainee_id: string; full_name: string; bytes: number }[];
  files: {
    task_files: { id: number; storage_path: string; file_name: string }[];
    submission_files: { id: number; storage_path: string | null; provider: string; file_name: string }[];
  };
}

interface FullReport {
  generated_at: string;
  trainees: Record<string, unknown>[];
  tasks: Record<string, unknown>[];
  submissions: Record<string, unknown>[];
  attendance: Record<string, unknown>[];
  points: Record<string, unknown>[];
  summary: Record<string, unknown>[];
  leaderboard: Record<string, unknown>[];
}

const TABS = [
  { key: 'contact', label: 'Contact' },
  { key: 'export', label: 'Export' },
  { key: 'storage', label: 'Storage' },
  { key: 'emails', label: 'Emails' },
  { key: 'drive', label: 'Google Drive' },
  { key: 'reset', label: 'Reset' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

function buildSheets(data: FullReport): Sheet[] {
  return [
    { name: 'Trainees', rows: data.trainees },
    { name: 'Tasks', rows: data.tasks },
    { name: 'Submissions', rows: data.submissions },
    { name: 'Attendance', rows: data.attendance },
    { name: 'Points', rows: data.points },
    { name: 'Summary', rows: data.summary },
    { name: 'Leaderboard', rows: data.leaderboard },
  ];
}

export default function Settings() {
  const toast = useToast();
  const [tab, setTab] = useState<TabKey>(() => { const requested = new URLSearchParams(window.location.search).get('tab'); return requested === 'storage' || requested === 'export' ? requested : 'contact'; });
  const [info, setInfo] = useState<SettingsResponse | null>(null);
  const [storage, setStorage] = useState<StorageResponse | null>(null);
  const [emails, setEmails] = useState<EmailLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [adminEmail, setAdminEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [programName, setProgramName] = useState('');
  const [batchName, setBatchName] = useState('');

  const [zipProgress, setZipProgress] = useState<number | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'task'; id: number; label: string } | { kind: 'trainee'; id: string; label: string } | null
  >(null);
  const [previewEmail, setPreviewEmail] = useState<EmailLogRow | null>(null);

  const load = useCallback(async () => {
    try {
      const [settingsRes, storageRes, emailRes] = await Promise.all([
        apiGet<SettingsResponse>('/api/admin?section=settings'),
        apiGet<StorageResponse>('/api/admin?section=storage'),
        apiGet<{ emails: EmailLogRow[] }>('/api/admin?section=emails'),
      ]);
      setInfo(settingsRes);
      setStorage(storageRes);
      setEmails(emailRes.emails);
      setAdminEmail(settingsRes.settings.admin_email || '');
      const savedWhatsApp = settingsRes.settings.admin_whatsapp || '';
      const localDigits = savedWhatsApp.replace(/\D/g, '').replace(/^92/, '').replace(/^0/, '');
      setWhatsapp(localDigits);
      setProgramName(settingsRes.settings.program_name || '');
      setBatchName(settingsRes.settings.batch_name || '');
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not load settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
    const params = new URLSearchParams(window.location.search);
    if (params.get('drive')) {
      setTab('drive');
      if (params.get('drive') === 'connected') toast.push('Google Drive connected.', 'success');
      else toast.push('Google Drive connection failed.', 'error');
    }
  }, [load, toast]);

  const saveContact = async () => {
    if (adminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(adminEmail.trim())) {
      toast.push('Please enter a valid Admin Officer email.', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiSend('/api/admin', 'PUT', {
        admin_email: adminEmail,
        admin_whatsapp: whatsapp.replace(/\D/g, '') ? `+92${whatsapp.replace(/\D/g, '')}` : '',
        program_name: programName,
        batch_name: batchName,
      });
      toast.push('Settings saved.', 'success');
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not save.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportAll = async (): Promise<FullReport> => {
    const data = await apiGet<FullReport>('/api/reports?type=full');
    const stamp = new Date().toISOString().slice(0, 10);
    await downloadWorkbook(buildSheets(data), `internship-export-${stamp}.xlsx`);
    return data;
  };

  const exportToDrive = async () => {
    setBusy(true);
    try {
      const data = await apiGet<FullReport>('/api/reports?type=full');
      const sheets = buildSheets(data);
      const res = await apiSend<{ url: string }>('/api/drive?action=export', 'POST', {
        fileBase64: await workbookToBase64(sheets),
        fileName: `Internship export ${new Date().toISOString().slice(0, 10)}`,
        convertToSheet: true,
      });
      toast.push('Export uploaded to Google Drive.', 'success');
      window.open(res.url, '_blank');
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Drive export failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const downloadZip = async () => {
    if (!storage) return;
    setBusy(true);
    setZipProgress(0);
    try {
      const taskPaths = storage.files.task_files.map((f) => f.storage_path).filter(Boolean);
      const subPaths = storage.files.submission_files
        .filter((f) => f.provider === 'supabase' && f.storage_path)
        .map((f) => f.storage_path as string);
      const files: { name: string; url: string }[] = [];
      if (taskPaths.length > 0) {
        const res = await apiSend<{ urls: { path: string; signedUrl: string }[] }>(
          '/api/admin?action=signed-urls',
          'POST',
          { bucket: 'task-files', paths: taskPaths }
        );
        res.urls.forEach((u) => files.push({ name: `task-files/${u.path}`, url: u.signedUrl }));
      }
      if (subPaths.length > 0) {
        const res = await apiSend<{ urls: { path: string; signedUrl: string }[] }>(
          '/api/admin?action=signed-urls',
          'POST',
          { bucket: 'submission-files', paths: subPaths }
        );
        res.urls.forEach((u) => files.push({ name: `submissions/${u.path}`, url: u.signedUrl }));
      }
      if (files.length === 0) {
        toast.push('There are no stored files to download.', 'info');
        return;
      }
      await downloadStorageZip(
        files,
        `internship-files-${new Date().toISOString().slice(0, 10)}.zip`,
        setZipProgress
      );
      toast.push('ZIP downloaded.', 'success');
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not build the ZIP.', 'error');
    } finally {
      setBusy(false);
      setZipProgress(null);
    }
  };

  const deleteFiles = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await apiSend<{ deleted: number }>('/api/admin?action=storage-delete', 'POST', {
        taskId: deleteTarget.kind === 'task' ? deleteTarget.id : undefined,
        traineeId: deleteTarget.kind === 'trainee' ? deleteTarget.id : undefined,
      });
      toast.push(`${res.deleted} file(s) deleted from storage.`, 'success');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not delete files.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const runReset = async () => {
    setBusy(true);
    try {
      await exportAll();
      await apiSend('/api/admin?action=reset', 'POST', { confirm: 'RESET' });
      toast.push('Batch data reset. Your export was downloaded first.', 'success');
      setResetOpen(false);
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Reset failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const connectDrive = async () => {
    try {
      const res = await apiGet<{ url: string }>('/api/drive?action=start');
      window.location.href = res.url;
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not start Google sign-in.', 'error');
    }
  };

  if (loading) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" subtitle="Contact details, exports, storage and batch reset." />

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === item.key
                ? 'bg-teal-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'contact' ? (
        <Card className="max-w-2xl space-y-4 p-5">
          <Field
            label="Admin Officer email"
            hint="New submissions and post-deadline summaries are sent here."
          >
            <input
              className={inputClass}
              value={adminEmail}
              onChange={(event) => setAdminEmail(event.target.value)}
              placeholder="admin@example.com"
            />
          </Field>
          <Field
            label="WhatsApp number"
            hint="Pakistan country code +92 is prefilled. Enter the remaining digits; trainees use this number for WhatsApp contact."
          >
            <div className="flex min-h-12 overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950">
              <span className="flex items-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">+92</span>
              <input
                type="tel"
                inputMode="tel"
                className="min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
                value={whatsapp}
                onChange={(event) => setWhatsapp(event.target.value)}
                placeholder="3001234567"
                aria-label="Admin WhatsApp number after country code +92"
              />
            </div>
          </Field>
          <Field label="Program name">
            <input className={inputClass} value={programName} onChange={(event) => setProgramName(event.target.value)} />
          </Field>
          <Field label="Batch name">
            <input className={inputClass} value={batchName} onChange={(event) => setBatchName(event.target.value)} />
          </Field>
          <Button onClick={saveContact} loading={busy}>
            Save settings
          </Button>
        </Card>
      ) : null}

      {tab === 'export' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-5">
            <h2 className="text-base font-extrabold">Export all data</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              One Excel file with trainees, tasks, submissions, grades, attendance, points,
              summary and leaderboard.
            </p>
            <Button icon={<Download className="h-5 w-5" />} onClick={() => void exportAll()} loading={busy}>
              Download Excel export
            </Button>
          </Card>

          <Card className="space-y-3 p-5">
            <h2 className="text-base font-extrabold">Files ZIP</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Every file stored in Supabase Storage, zipped. Google Drive files stay in Drive.
            </p>
            <Button
              variant="secondary"
              icon={<HardDrive className="h-5 w-5" />}
              onClick={() => void downloadZip()}
              loading={busy}
            >
              Download ZIP of files
            </Button>
            {zipProgress !== null ? (
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-teal-600"
                  style={{ width: `${Math.round(zipProgress * 100)}%` }}
                />
              </div>
            ) : null}
          </Card>

          <Card className="space-y-3 p-5 lg:col-span-2">
            <h2 className="text-base font-extrabold">Google Sheets / Drive</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Uploads the same export as a Google Sheet through the connected Google account.
              Exports are manual — nothing is backed up automatically.
            </p>
            {info?.drive.connected ? (
              <Button
                variant="secondary"
                icon={<Cloud className="h-5 w-5" />}
                onClick={() => void exportToDrive()}
                loading={busy}
              >
                Export to Google Sheets
              </Button>
            ) : (
              <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
                Connect Google Drive first (see the Google Drive tab).
              </p>
            )}
          </Card>
        </div>
      ) : null}

      {tab === 'storage' && storage ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card className="p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Supabase Storage used
              </p>
              <p className="mt-1 text-2xl font-extrabold">
                {formatBytes(storage.storage.supabase_bytes)}
              </p>
              <p className="text-xs text-slate-500">
                of {formatBytes(storage.storage.supabase_limit)} · {storage.storage.file_count} files
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-teal-600"
                  style={{
                    width: `${Math.min(
                      100,
                      (storage.storage.supabase_bytes / storage.storage.supabase_limit) * 100
                    )}%`,
                  }}
                />
              </div>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Database (estimated)
              </p>
              <p className="mt-1 text-2xl font-extrabold">
                {formatBytes(storage.storage.db_bytes_estimate)}
              </p>
              <p className="text-xs text-slate-500">of {formatBytes(storage.storage.db_limit)}</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-teal-600"
                  style={{
                    width: `${Math.min(
                      100,
                      (storage.storage.db_bytes_estimate / storage.storage.db_limit) * 100
                    )}%`,
                  }}
                />
              </div>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Google Drive files
              </p>
              <p className="mt-1 text-2xl font-extrabold">{formatBytes(storage.storage.drive_bytes)}</p>
              <p className="text-xs text-slate-500">Videos and files over 25 MB</p>
            </Card>
          </div>

          <Card className="p-5">
            <h2 className="mb-3 text-base font-extrabold">Delete old files</h2>
            <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
              Files stay in storage until you delete them here. Deleting removes the file from
              Supabase Storage and clears the file record — submissions, grades and points stay.
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-bold">By task</h3>
                <ul className="space-y-2">
                  {storage.by_task.map((row) => (
                    <li
                      key={row.task_id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800"
                    >
                      <span className="min-w-0 flex-1 truncate font-semibold">{row.title}</span>
                      <span className="text-xs text-slate-500">{formatBytes(row.bytes)}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="h-4 w-4" />}
                        onClick={() =>
                          setDeleteTarget({ kind: 'task', id: row.task_id, label: row.title })
                        }
                      >
                        Delete
                      </Button>
                    </li>
                  ))}
                  {storage.by_task.length === 0 ? (
                    <p className="text-sm text-slate-500">No submission files yet.</p>
                  ) : null}
                </ul>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-bold">By trainee</h3>
                <ul className="space-y-2">
                  {storage.by_trainee.map((row) => (
                    <li
                      key={row.trainee_id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800"
                    >
                      <span className="min-w-0 flex-1 truncate font-semibold">{row.full_name}</span>
                      <span className="text-xs text-slate-500">{formatBytes(row.bytes)}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="h-4 w-4" />}
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'trainee',
                            id: row.trainee_id,
                            label: row.full_name,
                          })
                        }
                      >
                        Delete
                      </Button>
                    </li>
                  ))}
                  {storage.by_trainee.length === 0 ? (
                    <p className="text-sm text-slate-500">No submission files yet.</p>
                  ) : null}
                </ul>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'emails' ? (
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Mail className="h-5 w-5 text-teal-600" />
            <h2 className="text-base font-extrabold">Email outbox</h2>
            <span className="text-xs text-slate-500">
              Reminders send at {info?.reminderHour ?? 9}:00 Asia/Karachi
            </span>
            <Button
              className="ml-auto"
              size="sm"
              variant="secondary"
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={async () => {
                try {
                  const res = await apiSend<{ sent: number; reason?: string; ran: boolean }>(
                    '/api/admin?action=email-sweep',
                    'POST',
                    { force: true }
                  );
                  toast.push(
                    res.ran
                      ? `Reminder sweep finished — ${res.sent} email(s) sent.`
                      : res.reason || 'Nothing to send.',
                    'success'
                  );
                  await load();
                } catch (err) {
                  toast.push(err instanceof Error ? err.message : 'Sweep failed.', 'error');
                }
              }}
            >
              Run reminder sweep now
            </Button>
          </div>
          {info?.smtpConfigured ? (
            <p className="mb-3 text-xs text-emerald-700 dark:text-emerald-400">
              Hostinger SMTP is configured — emails are delivered.
            </p>
          ) : (
            <p className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              SMTP is not configured yet, so emails are queued here instead of being delivered.
              Add the Hostinger SMTP values to your environment variables (see the README) and
              every queued email can be sent.
            </p>
          )}
          <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {emails.map((email) => (
              <div key={email.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{email.subject}</p>
                  <p className="truncate text-xs text-slate-500">
                    {email.recipient} · {formatDateTime(email.created_at)}
                  </p>
                  {email.error ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{email.error}</p>
                  ) : null}
                </div>
                <span
                  className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                    email.status === 'sent'
                      ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                      : email.status === 'failed'
                      ? 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200'
                      : email.status === 'skipped'
                      ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                      : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                  }`}
                >
                  {email.status}
                </span>
                <Button size="sm" variant="ghost" onClick={() => setPreviewEmail(email)}>
                  View
                </Button>
              </div>
            ))}
            {emails.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No emails yet.</p>
            ) : null}
          </div>
        </Card>
      ) : null}

      {tab === 'drive' ? (
        <Card className="max-w-2xl space-y-3 p-5">
          <h2 className="text-base font-extrabold">Google Drive connection</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Videos and files larger than 25 MB are uploaded to the Admin Officer’s personal Google
            Drive, in folders named after the task and the trainee.
          </p>
          {info?.drive.connected ? (
            <div className="space-y-3">
              <p className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                Connected as {info.drive.connectedEmail || 'your Google account'}.
              </p>
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await apiSend('/api/drive?action=disconnect', 'POST', {});
                    toast.push('Google Drive disconnected.', 'success');
                    await load();
                  } catch (err) {
                    toast.push(err instanceof Error ? err.message : 'Could not disconnect.', 'error');
                  }
                }}
              >
                Disconnect
              </Button>
            </div>
          ) : info?.drive.clientConfigured ? (
            <Button icon={<ExternalLink className="h-5 w-5" />} onClick={connectDrive}>
              Connect Google Drive
            </Button>
          ) : (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Google OAuth client credentials are not set. Add GOOGLE_DRIVE_CLIENT_ID and
              GOOGLE_DRIVE_CLIENT_SECRET to your environment variables, then reload this page.
              Until then, videos and large files are stored in Supabase Storage (up to 50 MB).
            </p>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            To move to a Google Workspace Shared Drive later, set GOOGLE_DRIVE_SHARED_DRIVE_ID —
            no code change is needed.
          </p>
        </Card>
      ) : null}

      {tab === 'reset' ? (
        <Card className="max-w-2xl space-y-3 border-rose-200 p-5 dark:border-rose-900/60">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
            <AlertTriangle className="h-5 w-5" />
            <h2 className="text-base font-extrabold">Reset for a new batch</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            This wipes tasks, submissions, grades, attendance, points, events, emails and the
            activity log. Trainee accounts and stored files are kept. All data is exported to
            Excel first.
          </p>
          <Button variant="danger" onClick={() => setResetOpen(true)}>
            Reset batch data
          </Button>
        </Card>
      ) : null}

      <ConfirmDialog
        open={resetOpen}
        title="Reset batch data?"
        message="Your full Excel export will download first, then all batch data will be deleted. Supabase Storage files are not deleted."
        confirmLabel="Export and reset"
        danger
        requireText="RESET"
        busy={busy}
        onConfirm={runReset}
        onCancel={() => setResetOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete stored files?"
        message={`All Supabase Storage files for "${deleteTarget?.label}" will be deleted. The submission records, grades and points stay in your reports.`}
        confirmLabel="Delete files"
        danger
        busy={busy}
        onConfirm={deleteFiles}
        onCancel={() => setDeleteTarget(null)}
      />

      <Modal
        open={Boolean(previewEmail)}
        onClose={() => setPreviewEmail(null)}
        title={previewEmail?.subject || 'Email'}
        size="lg"
      >
        {previewEmail ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">
              To {previewEmail.recipient} · {formatDateTime(previewEmail.created_at)}
            </p>
            <iframe
              title="Email preview"
              srcDoc={previewEmail.body_html}
              className="h-[60vh] w-full rounded-xl border border-slate-200 dark:border-slate-700"
            />
          </div>
        ) : null}
      </Modal>

      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <WhatsAppIcon className="h-5 w-5" />
        Trainees contact you on WhatsApp at {whatsapp || 'your number'}.
      </div>
    </div>
  );
}
