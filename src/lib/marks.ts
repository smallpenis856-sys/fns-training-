export interface WeeklyMark {
  trainee_id: string;
  week: number;
  task_marks: number;
  session_marks: number;
  debate_marks: number | null;
}

export const WEEKS = [1, 2, 3, 4, 5, 6] as const;
export const TASK_MAX = 10;
export const SESSION_MAX = 5;
export const DEBATE_MAX = 10;

export const weekMax = (week: number) => (week === 6 ? 25 : 15);

export function weekTotal(mark: WeeklyMark | undefined, week: number): number {
  if (!mark) return 0;
  return mark.task_marks + mark.session_marks + (week === 6 ? mark.debate_marks || 0 : 0);
}

export function marksTotals(marks: WeeklyMark[]) {
  const tasks = marks.reduce((sum, m) => sum + m.task_marks, 0);
  const sessions = marks.reduce((sum, m) => sum + m.session_marks, 0);
  const debates = marks.reduce((sum, m) => sum + (m.debate_marks || 0), 0);
  return { tasks, sessions, debates, overall: tasks + sessions + debates };
}
