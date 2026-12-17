export function isValidWeekDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function lastSixWeekStarts() {
  const start = new Date('2026-11-20T00:00:00Z');
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index * 7);
    return date.toISOString().slice(0, 10);
  });
}

export function weekStartFor(value) {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const weekday = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() - ((weekday + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function scoreWeekFor(value, weekStarts) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return '';
  if (!weekStarts) return weekStartFor(date);
  const timestamp = date.getTime();
  for (let index = 0; index < weekStarts.length; index += 1) {
    const start = new Date(`${weekStarts[index]}T00:00:00Z`).getTime();
    const end = start + 7 * 24 * 60 * 60 * 1000;
    if (timestamp >= start && timestamp < end) return weekStarts[index];
  }
  return '';
}

export function clampTaskPoints(value) {
  const points = Number(value);
  return Number.isInteger(points) ? Math.max(0, Math.min(10, points)) : 0;
}

export function decodeWeeklyLedger(rows = []) {
  return rows.flatMap((row) => {
    const match = /^weekly_(task|session)_points:(\d{4}-\d{2}-\d{2})$/.exec(row.reason || '');
    if (!match) return [];
    const existing = rows.find((candidate) => candidate.trainee_id === row.trainee_id && candidate.reason === `weekly_task_points:${match[2]}`);
    const sibling = rows.find((candidate) => candidate.trainee_id === row.trainee_id && candidate.reason === `weekly_session_points:${match[2]}`);
    return [{ trainee_id: row.trainee_id, week_start: match[2], task_points: existing?.points || 0, session_points: sibling?.points || 0 }];
  }).filter((row, index, all) => all.findIndex((candidate) => candidate.trainee_id === row.trainee_id && candidate.week_start === row.week_start) === index);
}

export function calculateTaskSessionPoints({ traineeId, submissions = [], tasks = [], sessionScores = [], events = [], weeklyScores = [], weekStarts = null }) {
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const eventById = new Map(events.map((event) => [event.id, event]));
  const overrides = new Map(weeklyScores.filter((row) => row.trainee_id === traineeId).map((row) => [row.week_start, row]));
  let taskPoints = 0;
  let sessionPoints = 0;

  for (const submission of submissions) {
    if (submission.trainee_id !== traineeId || submission.status !== 'approved') continue;
    const task = taskById.get(submission.task_id);
    const week = scoreWeekFor(task?.deadline || submission.submitted_at, weekStarts);
    if (weekStarts && !weekStarts.includes(week)) continue;
    if (week && overrides.has(week)) continue;
    taskPoints += Math.max(0, Math.min(5, Number(submission.points_awarded ?? submission.awarded_points) || 0));
  }

  for (const score of sessionScores) {
    if (score.trainee_id !== traineeId) continue;
    const event = eventById.get(score.session_id);
    const week = scoreWeekFor(event?.starts_at, weekStarts);
    if (weekStarts && !weekStarts.includes(week)) continue;
    if (week && overrides.has(week)) continue;
    sessionPoints += Math.max(0, Math.min(5, Number(score.points_awarded) || 0));
  }

  for (const row of overrides.values()) {
    if (weekStarts && !weekStarts.includes(row.week_start)) continue;
    taskPoints += clampTaskPoints(row.task_points);
    sessionPoints += Math.max(0, Math.min(5, Number(row.session_points) || 0));
  }

  return { task_points: taskPoints, session_points: sessionPoints };
}
