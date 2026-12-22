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
    require_admin_officer_approval: boolean;
    emails_enabled: boolean;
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

interface OfficerOption { id: string; full_name: string; username: string; officer_slot: 1 | 2 | null }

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
  { key: 'approvals', label: 'Admin Officers' },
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

const TEST_CATEGORIES = [
  { key: 'tasks', label: 'Tasks' },
  { key: 'events', label: 'Events' },
  { key: 'sessions', label: 'Sessions' },
  { key: 'debates', label: 'Debates' },
  { key: 'announcements', label: 'Announcements' },
  { key: 'all', label: 'All Emails' },
] as const;

type TestCategoryKey = (typeof TEST_CATEGORIES)[number]['key'];

interface TestEmailResult {
  sent: number;
  failed: number;
  total: number;
  details: { label: string; subject: string; sent: boolean; reason?: string }[];
}

export default function Settings() {
  const toast = useToast();
  const [tab, setTab] = useState<TabKey>(() => { const requested = new URLSearchParams(window.location.search).get('tab'); return requested === 'storage' || requested === 'export' ? requested : 'contact'; });
  const [info, setInfo] = useState<SettingsResponse | null>(null);
  const [storage, setStorage] = useState<StorageResponse | null>(null);
  const [emails, setEmails] = useState<EmailLogRow[]>([]);
  const [officers, setOfficers] = useState<OfficerOption[]>([]);
  const [officer1Id, setOfficer1Id] = useState('');
  const [officer2Id, setOfficer2Id] = useState('');
  const [approvalEnabled, setApprovalEnabled] = useState(true);
  const [emailsEnabled, setEmailsEnabled] = useState(true);
  const [testEmail, setTestEmail] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [testCategories, setTestCategories] = useState<TestCategoryKey[]>([]);
  const [testResult, setTestResult] = useState<TestEmailResult | null>(null);
  const [newOfficerName, setNewOfficerName] = useState('');
  const [newOfficerUsername, setNewOfficerUsername] = useState('');
  const [newOfficerEmail, setNewOfficerEmail] = useState('');
  const [newOfficerPassword, setNewOfficerPassword] = useState('');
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
      const [settingsRes, storageRes, emailRes, officerRes] = await Promise.all([
        apiGet<SettingsResponse>('/api/admin?section=settings'),
        apiGet<StorageResponse>('/api/admin?section=storage'),
        apiGet<{ emails: EmailLogRow[] }>('/api/admin?section=emails'),
        apiGet<{ officers: OfficerOption[] }>('/api/approvals?action=officers'),
      ]);
      setInfo(settingsRes);
      setApprovalEnabled(settingsRes.settings.require_admin_officer_approval !== false);
      setEmailsEnabled(settingsRes.settings.emails_enabled !== false);
      setStorage(storageRes);
      setEmails(emailRes.emails);
      setOfficers(officerRes.officers);
      setOfficer1Id(officerRes.officers.find((officer) => officer.officer_slot === 1)?.id || '');
      setOfficer2Id(officerRes.officers.find((officer) => officer.officer_slot === 2)?.id || '');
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

  const saveOfficerSlots = async () => {
    setBusy(true);
    try {
      await apiSend('/api/approvals?action=officers', 'POST', { officer1Id, officer2Id });
      toast.push('Admin Officer approval slots saved.', 'success');
      await load();
    } catch (err) { toast.push(err instanceof Error ? err.message : 'Could not save Admin Officers.', 'error'); }
    finally { setBusy(false); }
  };

  const setApprovalWorkflow = async (enabled: boolean) => {
    const previous = approvalEnabled;
    setApprovalEnabled(enabled);
    setBusy(true);
    try {
      await apiSend('/api/admin', 'PUT', { require_admin_officer_approval: enabled });
      toast.push(`Admin Officer Approval turned ${enabled ? 'ON' : 'OFF'}`, 'success');
    } catch (err) {
      setApprovalEnabled(previous);
      toast.push(err instanceof Error ? err.message : 'Could not update approval workflow.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const setEmailsGlobal = async (enabled: boolean) => {
    const previous = emailsEnabled;
    setEmailsEnabled(enabled);
    setBusy(true);
    try {
      await apiSend('/api/admin', 'PUT', { emails_enabled: enabled });
      toast.push(`System emails turned ${enabled ? 'ON' : 'OFF'}`, 'success');
    } catch (err) {
      setEmailsEnabled(previous);
      toast.push(err instanceof Error ? err.message : 'Could not update email setting.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleTestCategory = (key: TestCategoryKey) => {
    setTestCategories((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
    setTestResult(null);
  };

  const sendTestEmailTo = async () => {
    const to = testEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) {
      toast.push('Please enter a valid email address for the test.', 'error');
      return;
    }
    setTestBusy(true);
    setTestResult(null);
    try {
      const res = await apiSend<{ sent?: boolean | number; failed?: boolean | number; total?: number; details?: TestEmailResult['details']; reason?: string }>('/api/admin?action=email-test', 'POST', { email: to, categories: testCategories });
      if (Array.isArray(res.details)) {
        const sentCount = Number(res.sent || 0);
        const failedCount = Number(res.failed || 0);
        setTestResult({ sent: sentCount, failed: failedCount, total: Number(res.total || res.details.length), details: res.details });
        toast.push(res.reason || `${sentCount} test email(s) sent to ${to}${failedCount ? `, ${failedCount} failed` : ''}.`, failedCount ? 'error' : 'success');
      } else {
        toast.push(res.reason || (res.sent ? `Test email sent to ${to}.` : 'Test email failed.'), res.failed ? 'error' : 'success');
      }
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not send test email.', 'error');
    } finally {
      setTestBusy(false);
    }
  };

  const createOfficerAccount = async () => {
    if (!newOfficerName.trim() || !newOfficerUsername.trim() || newOfficerPassword.length < 8) {
      toast.push('Enter a name, username, and password of at least 8 characters.', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiSend('/api/approvals?action=officer-account', 'POST', { full_name: newOfficerName, username: newOfficerUsername, real_email: newOfficerEmail, password: newOfficerPassword });
      setNewOfficerName(''); setNewOfficerUsername(''); setNewOfficerEmail(''); setNewOfficerPassword('');
      toast.push('Admin Officer account created. Assign it to a slot above.', 'success');
      await load();
    } catch (err) { toast.push(err instanceof Error ? err.message : 'Could not create Admin Officer account.', 'error'); }
    finally { setBusy(false); }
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
      <PageHeader title="Settings" />

      {!emailsEnabled ? (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          System emails are OFF — automated emails to trainees and Admin Officers are paused and will not be sent.
        </p>
      ) : null}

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

      {tab === 'approvals' ? <div className="space-y-4">
        <Card className="max-w-3xl p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-base font-extrabold">Admin Officer Approval</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{approvalEnabled ? 'Enabled — New Tasks, Events, Sessions, Debates, and Announcements require approval from both Admin Officers before publishing.' : 'Disabled — New items publish directly to the Student Portal (and send emails immediately if Create & Email is used) without Admin Officer approval.'}</p>
            </div>
            <button type="button" role="switch" aria-checked={approvalEnabled} aria-label="Admin Officer Approval" disabled={busy} onClick={() => void setApprovalWorkflow(!approvalEnabled)} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-wait disabled:opacity-60 ${approvalEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'}`}>
              <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${approvalEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>
          <p className={`mt-3 text-xs font-bold ${approvalEnabled ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500'}`}>{approvalEnabled ? 'ON' : 'OFF'}</p>
        </Card>
        <Card className="max-w-3xl space-y-4 p-5">
          <h2 className="text-base font-extrabold">Two Admin Officer approval slots</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{approvalEnabled ? 'Every new Task, Event, Session, Debate, and Announcement stays unpublished until both officers approve. Rejections require a reason.' : 'New items publish immediately while this workflow is OFF. Previously pending items remain available in Approvals for review.'}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Admin Officer 1"><select className={inputClass} value={officer1Id} onChange={(event) => setOfficer1Id(event.target.value)}><option value="">Choose an Admin Officer</option>{officers.map((officer) => <option key={officer.id} value={officer.id}>{officer.full_name} (@{officer.username})</option>)}</select></Field>
            <Field label="Admin Officer 2"><select className={inputClass} value={officer2Id} onChange={(event) => setOfficer2Id(event.target.value)}><option value="">Choose a different Admin Officer</option>{officers.map((officer) => <option key={officer.id} value={officer.id} disabled={officer.id === officer1Id}>{officer.full_name} (@{officer.username})</option>)}</select></Field>
          </div>
          <Button onClick={() => void saveOfficerSlots()} loading={busy} disabled={!officer1Id || !officer2Id || officer1Id === officer2Id}>Save officer slots</Button>
        </Card>
        <Card className="max-w-3xl space-y-4 p-5">
          <h2 className="text-base font-extrabold">Create another Admin Officer</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name"><input className={inputClass} value={newOfficerName} onChange={(event) => setNewOfficerName(event.target.value)} /></Field>
            <Field label="Username"><input className={inputClass} value={newOfficerUsername} onChange={(event) => setNewOfficerUsername(event.target.value.toLowerCase())} autoCapitalize="none" /></Field>
            <Field label="Contact email (optional)"><input className={inputClass} value={newOfficerEmail} onChange={(event) => setNewOfficerEmail(event.target.value)} /></Field>
            <Field label="Password (minimum 8 characters)"><input type="password" className={inputClass} value={newOfficerPassword} onChange={(event) => setNewOfficerPassword(event.target.value)} /></Field>
          </div>
          <Button variant="secondary" onClick={() => void createOfficerAccount()} loading={busy}>Create Admin Officer account</Button>
        </Card>
      </div> : null}

      {tab === 'contact' ? (
        <Card className="max-w-2xl space-y-4 p-5">
          <Field label="Admin Officer email">
            <input
              className={inputClass}
              value={adminEmail}
              onChange={(event) => setAdminEmail(event.target.value)}
              placeholder="admin@example.com"
            />
          </Field>
          <Field label="WhatsApp number">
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
            <Button icon={<Download className="h-5 w-5" />} onClick={() => void exportAll()} loading={busy}>
              Download Excel export
            </Button>
          </Card>

          <Card className="space-y-3 p-5">
            <h2 className="text-base font-extrabold">Files ZIP</h2>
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
                Google Drive is not connected.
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
              Supabase Storage and clears the file record — submissions and points stay.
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
          <div className="mb-5 border-b border-slate-200 pb-5 dark:border-slate-700">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-extrabold">System emails</h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{emailsEnabled ? 'ON — Task, event, reminder and admin notification emails are sent as usual.' : 'OFF — All automated emails are blocked. Nothing will be sent to trainees or Admin Officers until you turn this back ON.'}</p>
                <p className={`mt-3 inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${emailsEnabled ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'}`}>{emailsEnabled ? 'Emails ON' : 'Emails OFF — paused'}</p>
              </div>
              <button type="button" role="switch" aria-checked={emailsEnabled} aria-label="Global system emails" disabled={busy} onClick={() => void setEmailsGlobal(!emailsEnabled)} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-wait disabled:opacity-60 ${emailsEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'}`}>
                <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${emailsEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>
            <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700">
              <Field label="Test email address"><input type="email" className={inputClass} value={testEmail} onChange={(event) => setTestEmail(event.target.value)} placeholder="you@example.com" /></Field>
              <div className="mt-3">
                <p className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Email categories</p>
                <div className="flex flex-wrap gap-2">
                  {TEST_CATEGORIES.map((cat) => {
                    const selected = testCategories.includes(cat.key);
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleTestCategory(cat.key)}
                        className={`rounded-full px-4 py-2 text-sm font-semibold transition ${selected ? 'bg-teal-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'}`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Select one or more categories. No category selected sends the generic SMTP test.</p>
              </div>
              <div className="mt-3">
                <Button onClick={() => void sendTestEmailTo()} loading={testBusy} disabled={!testEmail.trim()}>Test Email</Button>
              </div>
              {testResult ? (
                <div className={`mt-3 rounded-xl p-3 text-sm ${testResult.failed === 0 ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200' : testResult.sent > 0 ? 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200' : 'bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200'}`}>
                  <p className="font-semibold">{testResult.failed === 0 ? `Success: ${testResult.sent} test email(s) sent to ${testEmail.trim()}.` : testResult.sent > 0 ? `Partial: ${testResult.sent} sent, ${testResult.failed} failed.` : `Failed: all ${testResult.total} test email(s) failed.`}</p>
                  <ul className="mt-2 space-y-1 text-xs">
                    {testResult.details.map((d) => (
                      <li key={`${d.label}-${d.subject}`} className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{d.label}</span>
                        <span className="opacity-80">{d.subject}</span>
                        <span className={`rounded-full px-2 py-0.5 font-bold ${d.sent ? 'bg-emerald-600/15 text-emerald-800 dark:text-emerald-200' : 'bg-rose-600/15 text-rose-800 dark:text-rose-200'}`}>{d.sent ? 'Sent' : 'Failed'}</span>
                        {!d.sent && d.reason ? <span className="opacity-80">{d.reason}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Test emails go directly through SMTP and work even when global system emails are OFF.</p>
            </div>
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Mail className="h-5 w-5 text-teal-600" />
            <h2 className="text-base font-extrabold">Email outbox</h2>
            <span className="text-xs text-slate-500">
              Reminders send at {info?.reminderHour ?? 9}:00 Asia/Karachi
            </span>
            <Button
              size="sm"
              variant="secondary"
              icon={<Mail className="h-4 w-4" />}
              onClick={async () => {
                try {
                  const res = await apiSend<{ sent: number; failed: number; reason?: string }>('/api/admin?action=email-send-queued', 'POST', {});
                  toast.push(res.reason || `Queued emails: ${res.sent} sent${res.failed ? `, ${res.failed} failed` : ''}.`, res.failed ? 'error' : 'success');
                  await load();
                } catch (err) { toast.push(err instanceof Error ? err.message : 'Could not send queued emails.', 'error'); }
              }}
            >Send Queued Emails</Button>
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
              SMTP is configured — emails are delivered.
            </p>
          ) : (
            <p className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              SMTP is not configured. Emails are queued instead of being delivered.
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
                {(email.status === 'queued' || email.status === 'failed') ? <Button size="sm" variant="secondary" onClick={async () => {
                  try {
                    const res = await apiSend<{ sent: number; failed: number; reason?: string }>('/api/admin?action=email-retry', 'POST', { id: email.id });
                    toast.push(res.reason || (res.sent ? 'Email sent.' : 'Email delivery failed; see SMTP error below.'), res.failed ? 'error' : 'success');
                    await load();
                  } catch (err) { toast.push(err instanceof Error ? err.message : 'Retry failed.', 'error'); }
                }}>Retry</Button> : null}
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
              Google Drive is unavailable. Large files are stored in Supabase Storage (up to 50 MB).
            </p>
          )}
        </Card>
      ) : null}

      {tab === 'reset' ? (
        <Card className="max-w-2xl space-y-3 border-rose-200 p-5 dark:border-rose-900/60">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
            <AlertTriangle className="h-5 w-5" />
            <h2 className="text-base font-extrabold">Reset for a new batch</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            This wipes tasks, submissions, attendance, points, events, emails and the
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
        message={`All Supabase Storage files for "${deleteTarget?.label}" will be deleted. The submission records and points stay in your reports.`}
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

    </div>
  );
}
