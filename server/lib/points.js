// Read-only leaderboard totals are derived exclusively from the six-week scoring ledger.
import supabase from '../../api/db-client.js';
import { calculateTaskSessionPoints, decodeWeeklyLedger, lastSixWeekStarts } from './weeklyPoints.js';

/** Leaderboard: rank, name, points only. Deleted trainees never appear. */
export async function getLeaderboard() {
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id,full_name,roll_number,enrollment_status,is_deleted,leaderboard_hidden')
    .eq('role', 'trainee')
    .eq('is_hidden', false)
    .eq('leaderboard_hidden', false);
  const { data: weeklyScores } = await supabase.from('points_ledger').select('trainee_id,points,reason').like('reason', 'weekly_%_points:%');
  const rows = (profiles || []).map((profile) => {
    const base = calculateTaskSessionPoints({ traineeId: profile.id, weeklyScores: decodeWeeklyLedger(weeklyScores || []), weekStarts: lastSixWeekStarts() });
    return {
      trainee_id: profile.id,
      full_name: profile.full_name,
      roll_number: profile.roll_number || '',
      enrollment_status: profile.is_deleted ? 'removed' : profile.enrollment_status || 'active',
      task_points: base.task_points,
      session_points: base.session_points,
      points: base.task_points + base.session_points,
    };
  });
  rows.sort((a, b) => b.points - a.points || a.full_name.localeCompare(b.full_name));
  let rank = 0;
  let lastPoints = null;
  rows.forEach((row, index) => {
    if (row.points !== lastPoints) {
      rank = index + 1;
      lastPoints = row.points;
    }
    row.rank = rank;
  });
  return rows;
}
