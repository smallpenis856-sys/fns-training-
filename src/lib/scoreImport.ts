export type ImportTrainee = {
  trainee_id: string;
  username: string;
  weeks: Array<{ task_points: number; session_points: number }>;
};

export type ScoreImportResult = {
  updates: Map<string, Array<{ task_points: number; session_points: number }>>;
  matchedUsernames: Set<string>;
  unmatchedUsernames: string[];
  missingTraineeCount: number;
  populatedWeeks: number[];
  skippedBlankCells: number;
  errors: string[];
};

type WorkbookReader = {
  utils: { sheet_to_json: (sheet: unknown, options: Record<string, unknown>) => unknown[][] };
};

export function normalizeUsername(value: unknown) {
  return String(value ?? '').trim().replace(/^@+/, '').toLowerCase();
}

function headerKey(value: unknown) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function columnsFor(headers: unknown[], sheet: 'assignments' | 'weekly performance') {
  const usernameColumn = headers.findIndex((header) => headerKey(header) === 'username');
  const columns = Array.from({ length: 6 }, () => -1);
  headers.forEach((header, columnIndex) => {
    const name = headerKey(header);
    let match: RegExpMatchArray | null = null;
    if (sheet === 'assignments') {
      match = name.match(/^(?:assignment\s*\/\s*task|task|week)\s*(\d+)$/i);
    } else {
      match = name.match(/^(?:week|session)\s*(\d+)$/i);
    }
    const week = Number(match?.[1]);
    if (week >= 1 && week <= 6 && columns[week - 1] === -1) columns[week - 1] = columnIndex;
  });
  return { usernameColumn, columns };
}

export function parseProgressWorkbook(workbook: WorkbookReader, sheets: Record<string, unknown>, sheetNames: string[], trainees: ImportTrainee[]): ScoreImportResult {
  const result: ScoreImportResult = {
    updates: new Map(trainees.map((trainee) => [trainee.trainee_id, trainee.weeks.map((week) => ({ ...week }))])),
    matchedUsernames: new Set(),
    unmatchedUsernames: [],
    missingTraineeCount: 0,
    populatedWeeks: [],
    skippedBlankCells: 0,
    errors: [],
  };
  const roster = new Map(trainees.map((trainee) => [normalizeUsername(trainee.username), trainee]));
  const importedUsers = new Set<string>();
  const validCells: Array<{ id: string; username: string; week: number; category: 'task_points' | 'session_points'; value: number }> = [];
  const seen = new Set<string>();
  const sheetLookup = new Map(sheetNames.map((name) => [name.trim().toLowerCase(), name]));

  for (const requiredName of ['Assignments', 'Weekly Performance'] as const) {
    const actualName = sheetLookup.get(requiredName.toLowerCase());
    if (!actualName) {
      result.errors.push(`Sheet “${requiredName}”: required worksheet was not found.`);
      continue;
    }
    const sheet = sheets[actualName];
    const rows = workbook.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true, blankrows: true });
    if (rows.length > 5001 || rows.some((row) => row.length > 256)) {
      result.errors.push(`Sheet “${actualName}”: worksheet is too large to import safely (maximum 5,000 data rows and 256 columns).`);
      continue;
    }
    const headers = rows[0] || [];
    const { usernameColumn, columns } = columnsFor(headers, requiredName.toLowerCase() as 'assignments' | 'weekly performance');
    if (usernameColumn < 0) {
      result.errors.push(`Sheet “${actualName}”: required Username column was not found.`);
      continue;
    }
    const category = requiredName === 'Assignments' ? 'task_points' : 'session_points';
    const max = category === 'task_points' ? 10 : 5;

    for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex] || [];
      const rawUsername = row[usernameColumn];
      const username = normalizeUsername(rawUsername);
      if (!username) continue;
      const rowNumber = rowIndex + 1;
      const rowKey = `${actualName.toLowerCase()}::${username}`;
      if (seen.has(rowKey)) {
        result.errors.push(`Sheet “${actualName}”, row ${rowNumber}, username “${String(rawUsername)}”, column “Username”: duplicate username row ignored.`);
        continue;
      }
      seen.add(rowKey);
      const trainee = roster.get(username);
      if (!trainee) {
        if (!result.unmatchedUsernames.includes(String(rawUsername).trim())) result.unmatchedUsernames.push(String(rawUsername).trim());
        continue;
      }
      importedUsers.add(trainee.trainee_id);
      result.matchedUsernames.add(username);

      let rowValid = true;
      const rowCells: typeof validCells = [];
      columns.forEach((columnIndex, weekIndex) => {
        if (columnIndex < 0) return;
        const value = row[columnIndex];
        const columnName = String(headers[columnIndex] ?? '').trim() || `column ${columnIndex + 1}`;
        if (value === '' || value === null || value === undefined) {
          result.skippedBlankCells += 1;
          return;
        }
        if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || value < 0 || value > max) {
          result.errors.push(`Sheet “${actualName}”, row ${rowNumber}, username “${String(rawUsername)}”, column “${columnName}”: expected a whole number from 0 to ${max}.`);
          rowValid = false;
          return;
        }
        rowCells.push({ id: trainee.trainee_id, username, week: weekIndex, category, value });
      });
      if (rowValid) validCells.push(...rowCells);
    }
  }

  validCells.forEach(({ id, week, category, value }) => {
    const score = result.updates.get(id);
    if (score) score[week][category] = value;
    if (!result.populatedWeeks.includes(week + 1)) result.populatedWeeks.push(week + 1);
  });
  result.populatedWeeks.sort((a, b) => a - b);
  result.missingTraineeCount = Math.max(0, trainees.length - importedUsers.size);
  return result;
}
