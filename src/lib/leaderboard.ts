import type { LeaderboardRow } from './types';

export type RankedLeaderboardRow = LeaderboardRow & { displayRank: number };

export function isActiveRow(row: LeaderboardRow): boolean {
  return !row.enrollment_status || row.enrollment_status === 'active';
}

/** Active-only competition ranking (1, 2, 2, 4). Left/removed rows get no rank and never enter the podium. */
export function rankLeaderboard(rows: LeaderboardRow[]) {
  let rank = 0;
  let lastPoints: number | null = null;
  const active: RankedLeaderboardRow[] = rows
    .filter(isActiveRow)
    .sort((a, b) => (b.points || 0) - (a.points || 0) || a.full_name.localeCompare(b.full_name))
    .map((row, index) => {
      if (row.points !== lastPoints) {
        rank = index + 1;
        lastPoints = row.points;
      }
      return { ...row, displayRank: rank };
    });
  return { active, inactive: rows.filter((row) => !isActiveRow(row)) };
}

export function leaderContext(rows: LeaderboardRow[]) {
  const { active, inactive } = rankLeaderboard(rows);
  const meAny = rows.find((row) => row.is_me) || null;
  const me = active.find((row) => row.is_me) || null;
  const leader = active[0] && active[0].points > 0 ? active[0] : null;
  const tiedTop = Boolean(leader) && active.filter((row) => row.points === leader!.points).length > 1;
  const isTopActiveLeader = Boolean(me && me.displayRank === 1 && me.points > 0);
  const gapToLeader = leader && meAny ? Math.max(0, leader.points - (meAny.points || 0)) : null;
  const secondPoints = leader ? active.find((row) => row.points < leader.points)?.points : undefined;
  return { active, inactive, meAny, me, leader, tiedTop, isTopActiveLeader, gapToLeader, secondPoints };
}
