import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseProgressWorkbook } from '../src/lib/scoreImport.ts';

const expected = [
  { username: '@zainab', display: 'Zainab', task: [10, 10, 7], session: [5, 5], totals: [27, 10, 37] },
  { username: '@samad', display: 'Samad', task: [10, 7, 0], session: [5, 4], totals: [17, 9, 26] },
  { username: '@hafiza', display: 'Hafiza', task: [10, 2, 0], session: [5, 4], totals: [12, 9, 21] },
  { username: '@farzeen', display: 'Farzeen', task: [8, 0, 0], session: [5, 2], totals: [8, 7, 15] },
  { username: '@hira', display: 'Hira', task: [4, 0, ''], session: [5, 5], totals: [4, 10, 14] },
  { username: '@aliesha', display: 'Aliesha', task: [6, 0, 0], session: [5, 2], totals: [6, 7, 13] },
];
const portal = [...expected.map((person, index) => ({
  trainee_id: `trainee-${index}`,
  username: person.username.slice(1),
  weeks: Array.from({ length: 6 }, (_, week) => ({ task_points: week >= 3 ? 3 : 0, session_points: week >= 3 ? 2 : 0 })),
})), { trainee_id: 'absent', username: '@ammara', weeks: Array.from({ length: 6 }, () => ({ task_points: 4, session_points: 3 })) }];

function makeWorkbook(assignments, weekly) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(assignments), ' assignments ');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(weekly), 'WEEKLY PERFORMANCE');
  return workbook;
}
const assignments = [[' USERNAME ', 'Student Name', ' Assignment / Task 1 ', 'Task 2', 'Task 3']];
const weekly = [[' username ', 'Student Name', ' Week 1 ', 'Session 2']];
expected.forEach((person) => {
  assignments.push([person.username, person.display, ...person.task]);
  weekly.push([person.username, person.display, ...person.session]);
});
assignments.push(['@unknown', 'Not in portal', 5, 3, 1]);
const wb = makeWorkbook(assignments, weekly);
const result = parseProgressWorkbook(XLSX, wb.Sheets, wb.SheetNames, portal);
assert.equal(result.errors.length, 0);
assert.equal(result.matchedUsernames.size, 6);
assert.deepEqual(result.unmatchedUsernames, ['@unknown']);
assert.equal(result.missingTraineeCount, 1);
assert.equal(result.skippedBlankCells, 1);
for (const [index, person] of expected.entries()) {
  const scores = result.updates.get(`trainee-${index}`);
  const taskTotal = scores.slice(0, 3).reduce((sum, score) => sum + score.task_points, 0);
  const sessionTotal = scores.slice(0, 2).reduce((sum, score) => sum + score.session_points, 0);
  assert.deepEqual([taskTotal, sessionTotal, taskTotal + sessionTotal], person.totals, `${person.username} totals`);
  assert.deepEqual(scores.slice(3), portal[index].weeks.slice(3), `${person.username} absent weeks stay untouched`);
}
assert.deepEqual(result.updates.get('absent'), portal.at(-1).weeks, 'portal trainee missing from file stays untouched');
assert.equal(result.updates.get('trainee-4')[2].task_points, 0, 'blank score cell preserves a zero');
const nonzeroBlankGrid = portal.map((trainee, index) => index === 4 ? { ...trainee, weeks: trainee.weeks.map((week, weekIndex) => weekIndex === 2 ? { ...week, task_points: 6 } : week) } : trainee);
const blankPreserved = parseProgressWorkbook(XLSX, wb.Sheets, wb.SheetNames, nonzeroBlankGrid);
assert.equal(blankPreserved.updates.get('trainee-4')[2].task_points, 6, 'blank score cell preserves a nonzero existing score');

const invalidWb = makeWorkbook(
  [['Username', 'Assignment / Task 1', 'Task 2', 'Task 3'], ['@hafiza', 11, -1, 'text']],
  [['Username', 'Week 1', 'Session 2', 'Session 3'], ['@hafiza', 6, -1, 'text']],
);
const invalid = parseProgressWorkbook(XLSX, invalidWb.Sheets, invalidWb.SheetNames, portal);
assert.equal(invalid.errors.length, 6, 'out-of-range and nonnumeric values are reported');
assert.ok(invalid.errors.every((error) => /sheet .*row 2.*username .*column/i.test(error)), 'errors include sheet, row, username, and column');
assert.deepEqual(invalid.updates.get('trainee-2').slice(0, 3), portal[2].weeks.slice(0, 3), 'invalid worksheet rows do not alter grid values');

console.log('score import fixture checks passed');
