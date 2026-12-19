import supabase from '../../api/db-client.js';
import { sendEmail, taskEmailHtml, eventEmailHtml } from './email.js';

const appUrl = () => process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://fns-training.vercel.app';

export async function approvalWorkflowEnabled() {
  const { data, error } = await supabase.from('portal_settings').select('value').eq('key', 'require_admin_officer_approval').maybeSingle();
  if (error) throw error;
  return data?.value ?? true;
}

export async function sendPublishedContentEmails(type, item) {
  if (!item.send_email_on_publish || item.email_sent_at) return;
  const table = type === 'task' ? 'tasks' : 'events';
  let ids = [];
  if (type === 'task') {
    const { data: assignments } = await supabase.from('task_assignments').select('trainee_id').eq('task_id', item.id);
    ids = [...new Set((assignments || []).map((assignment) => assignment.trainee_id))];
  } else ids = Array.isArray(item.recipient_ids) ? item.recipient_ids : [];
  if (!ids.length) {
    await supabase.from(table).update({ email_sent_at: new Date().toISOString() }).eq('id', item.id).eq('approval_status', 'approved').is('email_sent_at', null);
    return;
  }
  let profilesQuery = supabase.from('profiles').select('id,full_name,real_email,is_lahore').in('id', ids).eq('role', 'trainee').eq('is_deleted', false).eq('enrollment_status', 'active').eq('is_hidden', false);
  if (type === 'event' && item.type === 'professional_visit') profilesQuery = profilesQuery.eq('is_lahore', true);
  const { data: profiles } = await profilesQuery;
  let failed = false;
  for (const profile of profiles || []) {
    if (!profile.real_email) continue;
    const isTask = type === 'task';
    const result = await sendEmail({
      to: profile.real_email,
      subject: isTask ? `New task: ${item.title}` : item.type === 'announcement' ? `Announcement: ${item.title}` : `Upcoming event: ${item.title}`,
      html: isTask
        ? taskEmailHtml({ traineeName: (profile.full_name || 'Trainee').split(' ')[0], task: item, kind: 'new', appUrl: appUrl() })
        : eventEmailHtml({ traineeName: (profile.full_name || 'Trainee').split(' ')[0], event: item, appUrl: appUrl() }),
      dedupeKey: `content-email:${type}:${item.id}:${profile.id}`,
      category: isTask ? 'new_task' : 'event',
      traineeId: profile.id,
    });
    if (result.failed) failed = true;
  }
  if (!failed) await supabase.from(table).update({ email_sent_at: new Date().toISOString() }).eq('id', item.id).eq('approval_status', 'approved').is('email_sent_at', null);
}

export async function currentApprovalOfficers() {
  const { data, error } = await supabase.from('profiles')
    .select('id,full_name,officer_slot')
    .eq('role', 'admin').eq('is_deleted', false).in('officer_slot', [1, 2]);
  if (error) throw error;
  const first = (data || []).find((row) => row.officer_slot === 1);
  const second = (data || []).find((row) => row.officer_slot === 2);
  if (!first || !second || first.id === second.id) throw new Error('Assign both Admin Officer approval slots in Settings before submitting content.');
  return { first, second };
}

export async function approvalFields(creatorId, { forceApproval = false } = {}) {
  const enabled = forceApproval || await approvalWorkflowEnabled();
  if (!enabled) {
    return {
      created_by: creatorId,
      approval_status: 'approved',
      officer_1_status: 'approved',
      officer_2_status: 'approved',
      rejection_reason: null,
      rejected_by_name: null,
    };
  }
  const { first, second } = await currentApprovalOfficers();
  return {
    created_by: creatorId,
    approval_status: 'pending_approval',
    officer_1_id: first.id,
    officer_1_status: 'pending',
    officer_1_comment: null,
    officer_1_reviewed_at: null,
    officer_2_id: second.id,
    officer_2_status: 'pending',
    officer_2_comment: null,
    officer_2_reviewed_at: null,
    rejection_reason: null,
    rejected_by_name: null,
  };
}

export function resetApprovalFields() {
  return {
    approval_status: 'pending_approval',
    officer_1_status: 'pending',
    officer_1_comment: null,
    officer_1_reviewed_at: null,
    officer_2_status: 'pending',
    officer_2_comment: null,
    officer_2_reviewed_at: null,
    rejection_reason: null,
    rejected_by_name: null,
  };
}
