// Self-check for the active-only leaderboard ranking helper.
// Run: node --experimental-strip-types scripts/check-leaderboard.mjs
import assert from 'node:assert/strict';
import { rankLeaderboard, leaderContext } from '../src/lib/leaderboard.ts';

const row = (full_name, points, enrollment_status = 'active', is_me = false) => ({
  rank: 0,
  full_name,
  points,
  enrollment_status,
  is_me,
});

// (a) Active sole #1 sees the gift spotlight; a higher-scoring Left trainee never enters the podium.
{
  const rows = [row('Ansa Anwaar', 50, 'left'), row('Meera Shah', 37, 'active', true), row('Zara Khan', 30), row('Omar Ali', 20)];
  const ctx = leaderContext(rows);
  assert.equal(ctx.isTopActiveLeader, true);
  assert.equal(ctx.tiedTop, false);
  assert.equal(ctx.me.displayRank, 1);
  assert.deepEqual(ctx.active.slice(0, 3).map((r) => r.full_name), ['Meera Shah', 'Zara Khan', 'Omar Ali']);
  assert.equal(ctx.inactive.length, 1);
  assert.equal(ctx.inactive[0].full_name, 'Ansa Anwaar');
}

// (b) Active tied #1 shares the top spot.
{
  const rows = [row('Meera Shah', 37, 'active', true), row('Zara Khan', 37), row('Omar Ali', 20)];
  const ctx = leaderContext(rows);
  assert.equal(ctx.isTopActiveLeader, true);
  assert.equal(ctx.tiedTop, true);
  assert.deepEqual(ctx.active.map((r) => r.displayRank), [1, 1, 3]);
}

// (c) Active #2 knows the exact gap; active #4 lands in the standings with rank 4.
{
  const second = leaderContext([row('Zara Khan', 37), row('Meera Shah', 30, 'active', true), row('Omar Ali', 20)]);
  assert.equal(second.me.displayRank, 2);
  assert.equal(second.gapToLeader, 7);
  assert.equal(second.isTopActiveLeader, false);

  const fourth = leaderContext([row('A One', 40), row('B Two', 35), row('C Three', 30), row('Meera Shah', 25, 'active', true), row('D Four', 10)]);
  assert.equal(fourth.me.displayRank, 4);
  assert.equal(fourth.active.slice(3)[0].is_me, true);
}

// (d) Left trainee is excluded from active ranking/podium and kept as inactive.
{
  const rows = [row('Ansa Anwaar', 45, 'left', true), row('Meera Shah', 37), row('Zara Khan', 30), row('Omar Ali', 20)];
  const ctx = leaderContext(rows);
  assert.equal(ctx.me, null);
  assert.equal(ctx.meAny.full_name, 'Ansa Anwaar');
  assert.equal(ctx.active[0].full_name, 'Meera Shah');
  assert.equal(rankLeaderboard(rows).active.some((r) => r.full_name === 'Ansa Anwaar'), false);
}

// Empty / all-zero cohorts do not crash and never look like a gift leader.
{
  assert.equal(leaderContext([]).leader, null);
  const zero = leaderContext([row('Meera Shah', 0, 'active', true), row('Zara Khan', 0)]);
  assert.equal(zero.leader, null);
  assert.equal(zero.isTopActiveLeader, false);
}

console.log('leaderboard checks passed (sole #1, tied #1, #2/#4 gap, Left excluded, empty/zero)');
