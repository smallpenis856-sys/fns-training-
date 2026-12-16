import { useCallback, useEffect, useState } from 'react';
import { Check, Clock3, RefreshCw, X } from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { formatDate, formatDateTime } from '../../lib/format';
import { Button, Card, EmptyState, Field, Modal, PageHeader, Skeleton, inputClass } from '../../components/ui';
import { FormattedText } from '../../components/FormattedText';

type ApprovalItem = {
  id: number;
  content_type: string;
  title: string;
  description?: string | null;
  message?: string | null;
  deadline?: string;
  starts_at?: string;
  location?: string | null;
  meeting_link?: string | null;
  rejection_reason?: string | null;
  rejected_by_name?: string | null;
  approval_status: 'pending_approval' | 'approved' | 'rejected';
  send_email_on_publish?: boolean;
  officer_1_id: string;
  officer_1_status: string;
  officer_2_id: string;
  officer_2_status: string;
  created_by?: string;
  creator_name?: string;
  recipient_names?: string[];
  attachments?: { file_name: string; storage_path?: string }[];
};
type Reviewer = { id: string; full_name: string; officer_slot: 1 | 2 | null };

export default function Approvals() {
  const { profile } = useAuth();
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<ApprovalItem | null>(null);
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [comment, setComment] = useState('');
  const [filter, setFilter] = useState<'pending_approval' | 'rejected'>('pending_approval');

  const load = useCallback(async () => {
    try {
      setError('');
      const result = await apiGet<{ items: ApprovalItem[]; profiles: Reviewer[] }>('/api/approvals');
      setItems(result.items || []);
      setReviewers(result.profiles || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load approvals.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const review = async () => {
    if (!selected || (decision === 'rejected' && !comment.trim())) return;
    setBusy(true);
    try {
      const contentType = selected.content_type === 'task' ? 'task' : 'event';
      const result = await apiSend<{ approved: boolean; rejected: boolean }>('/api/approvals', 'POST', { contentType, id: selected.id, decision, comment });
      setSelected(null); setComment('');
      window.dispatchEvent(new CustomEvent('approval-updated'));
      await load();
      if (result.approved) setFilter('pending_approval');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save your decision.'); }
    finally { setBusy(false); }
  };

  const visible = items.filter((item) => item.approval_status === filter);
  const reviewerName = (id: string) => reviewers.find((reviewer) => reviewer.id === id)?.full_name || 'Admin Officer';
  const isDesignated = profile?.officer_slot === 1 || profile?.officer_slot === 2;
  const openDecision = (item: ApprovalItem, next: 'approved' | 'rejected') => { setSelected(item); setDecision(next); setComment(''); };

  if (loading) return <div className="space-y-4"><Skeleton className="h-10 w-48"/><Skeleton className="h-64"/></div>;
  return <div className="space-y-5">
    <PageHeader title="Approvals" subtitle="Content is published to trainees only after both designated Admin Officers approve it." action={<Button variant="secondary" size="sm" icon={<RefreshCw className="h-4 w-4"/>} onClick={() => void load()}>Refresh</Button>} />
    {error ? <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p> : null}
    <div className="flex gap-2"><Button size="sm" variant={filter === 'pending_approval' ? 'primary' : 'secondary'} onClick={() => setFilter('pending_approval')}>Pending approval</Button><Button size="sm" variant={filter === 'rejected' ? 'primary' : 'secondary'} onClick={() => setFilter('rejected')}>Returned / Rejected</Button></div>
    {!isDesignated && filter === 'pending_approval' ? <p className="text-sm text-slate-500">Read-only queue. Only the two designated Admin Officers can submit decisions.</p> : null}
    {visible.length === 0 ? <EmptyState icon={<Clock3 className="h-7 w-7"/>} title={filter === 'rejected' ? 'No returned items' : 'No pending approvals'} description="There are no items in this queue right now."/> : <div className="space-y-3">{visible.map((item) => {
      const slot = profile?.officer_slot;
      const myStatus = slot === 1 ? item.officer_1_status : slot === 2 ? item.officer_2_status : null;
      const assignedToMe = (slot === 1 && item.officer_1_id === profile?.id) || (slot === 2 && item.officer_2_id === profile?.id);
      const canReview = item.approval_status === 'pending_approval' && assignedToMe && myStatus === 'pending';
      return <Card key={`${item.content_type}-${item.id}`} className="border border-gray-200/80 p-5 dark:border-slate-700"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-200">{item.content_type === 'speech' ? 'Speaking Topic' : item.content_type}</span><h2 className="mt-2 text-lg font-extrabold">{item.title}</h2></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${item.approval_status === 'rejected' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>{item.approval_status === 'rejected' ? 'Rejected' : 'Pending approval'}</span></div>
        <div className="mt-3 mb-3 rounded-xl border border-[#146C38]/35 bg-[#F2F9F4] p-3.5 sm:p-4 text-sm text-gray-800 leading-relaxed whitespace-pre-line break-words dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-slate-200"><FormattedText>{item.description || item.message || 'No description provided.'}</FormattedText></div>
        <p className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-bold ${item.send_email_on_publish ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{item.send_email_on_publish ? 'Email trainees after approval' : 'Publish without email'}</p>
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><p><strong>{item.deadline ? 'Deadline' : 'Date'}:</strong> {item.deadline ? formatDate(item.deadline) : item.starts_at ? formatDateTime(item.starts_at) : '—'}</p><p><strong>Location / Link:</strong> {item.meeting_link || item.location || '—'}</p><p><strong>Created by:</strong> {item.creator_name || 'Admin Officer'}</p><p><strong>Target recipients:</strong> {item.recipient_names?.join(', ') || 'All active trainees'}</p></div>
        {item.attachments?.length ? <div className="mt-3"><p className="text-sm font-bold">Attachments</p><ul className="mt-1 list-inside list-disc text-sm text-slate-600">{item.attachments.map((file, i) => <li key={`${file.file_name}-${i}`}>{file.file_name}</li>)}</ul></div> : null}
        <div className="mt-4 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-slate-100 px-3 py-1.5">Officer 1 · {reviewerName(item.officer_1_id)}: {item.officer_1_status}</span><span className="rounded-full bg-slate-100 px-3 py-1.5">Officer 2 · {reviewerName(item.officer_2_id)}: {item.officer_2_status}</span></div>
        {item.rejection_reason ? <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><strong>Rejected by:</strong> {item.rejected_by_name || 'Admin Officer'}<br/><strong>Reason:</strong> {item.rejection_reason}</div> : null}
        {canReview ? <div className="mt-4 flex gap-2"><Button size="sm" icon={<Check className="h-4 w-4"/>} onClick={() => openDecision(item, 'approved')}>Approve</Button><Button size="sm" variant="danger" icon={<X className="h-4 w-4"/>} onClick={() => openDecision(item, 'rejected')}>Reject</Button></div> : item.approval_status === 'pending_approval' ? <p className="mt-3 text-xs text-slate-500">Awaiting decision from {item.officer_1_status === 'pending' ? reviewerName(item.officer_1_id) : reviewerName(item.officer_2_id)}.</p> : null}
      </Card>;
    })}</div>}
    <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={decision === 'approved' ? 'Approve this item?' : 'Reject this item'} footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setSelected(null)} disabled={busy}>Cancel</Button><Button variant={decision === 'rejected' ? 'danger' : 'primary'} loading={busy} disabled={decision === 'rejected' && !comment.trim()} onClick={() => void review()}>{decision === 'approved' ? 'Confirm approval' : 'Submit rejection'}</Button></div>}>
      <Field label={decision === 'rejected' ? 'Rejection reason' : 'Optional remark'} required={decision === 'rejected'}><textarea className={`${inputClass} min-h-24`} value={comment} onChange={(event) => setComment(event.target.value)} placeholder={decision === 'rejected' ? 'Explain what needs to be corrected' : 'Add an optional note'} /></Field>
    </Modal>
  </div>;
}
