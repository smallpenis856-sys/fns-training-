import supabase from '../../api/db-client.js';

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

export async function approvalFields(creatorId) {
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
