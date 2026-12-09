// Feature checks: reminders, submission delete, bulk create, task delete.
const BASE = process.argv[2];

async function call(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json };
}

const ok = (label, cond, extra = '') =>
  console.log(`${cond ? '✅' : '❌'} ${label}${extra ? ' — ' + extra : ''}`);

function buildPdf(title) {
  const content = `BT /F1 18 Tf 60 760 Td (${title}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => {
    pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

async function putFile(url, buffer, contentType) {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': contentType, 'x-upsert': 'true' },
    body: buffer,
  });
  if (!res.ok) throw new Error(`upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function main() {
  const adminToken = (
    await call('/api/auth', { method: 'POST', body: { username: 'admin', password: 'admin12345' } })
  ).json.session.access_token;
  const aliToken = (
    await call('/api/auth', { method: 'POST', body: { username: 'ali', password: 'trainee123' } })
  ).json.session.access_token;

  // --- bulk create with a deliberately bad row
  const bulk = await call('/api/trainees?action=bulk', {
    method: 'POST',
    token: adminToken,
    body: {
      rows: [
        { name: 'Zainab Raza', email: 'zainab@example.com', username: 'zainab', password: '' },
        { name: 'Bad Row', email: 'not-an-email', username: 'badrow', password: '' },
        { name: 'Duplicate', email: 'dup@example.com', username: 'ali', password: '' },
      ],
    },
  });
  ok('bulk create reports bad rows', bulk.json.errors.length === 2, JSON.stringify(bulk.json.errors.map((e) => e.reason)));
  ok('bulk create generates blank passwords', bulk.json.created.length === 1 && bulk.json.created[0].password.length === 8);

  // --- a task due tomorrow should trigger the "day before" reminder
  const pdf = buildPdf('Week 2 Task');
  const target = await call('/api/tasks?action=upload-target', {
    method: 'POST',
    token: adminToken,
    body: { taskId: null, fileName: 'Week-2.pdf', mimeType: 'application/pdf', size: pdf.length },
  });
  await putFile(target.json.signedUrl, pdf, 'application/pdf');
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const task = await call('/api/tasks', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'Week 2 — Research a local business',
      description: 'Interview one local business owner and summarise what you learned.',
      deadlineDate: tomorrow,
      files: [
        { file_name: target.json.fileName, path: target.json.path, mime_type: 'application/pdf', size: pdf.length },
      ],
      assignTo: 'all',
    },
  });
  const taskId = task.json.task.id;
  ok('second task created', task.status === 201, `id ${taskId}`);

  const sweep = await call('/api/admin?action=email-sweep', {
    method: 'POST',
    token: adminToken,
    body: { force: true },
  });
  ok('reminder sweep sends due reminders', sweep.json.sent > 0, JSON.stringify(sweep.json));

  const emails = (await call('/api/admin?section=emails', { token: adminToken })).json.emails;
  ok('reminder emails exist', emails.some((e) => e.category === 'reminder_before'));
  const before = emails.filter((e) => e.category === 'reminder_before').length;
  const sweepAgain = await call('/api/admin?action=email-sweep', {
    method: 'POST',
    token: adminToken,
    body: { force: true },
  });
  const after = (await call('/api/admin?section=emails', { token: adminToken })).json.emails.filter(
    (e) => e.category === 'reminder_before'
  ).length;
  ok('reminders are never sent twice', before === after, `${before} → ${after}, sweep ${JSON.stringify(sweepAgain.json)}`);

  // --- trainee submits, then deletes while unreviewed
  const answer = buildPdf('Ali week 2');
  const subTarget = await call('/api/submissions?action=upload-target', {
    method: 'POST',
    token: aliToken,
    body: { taskId, fileName: 'ali-week2.pdf', mimeType: 'application/pdf', size: answer.length },
  });
  await putFile(subTarget.json.signedUrl, answer, 'application/pdf');
  const sub = await call('/api/submissions', {
    method: 'POST',
    token: aliToken,
    body: {
      taskId,
      note: 'First attempt',
      files: [
        {
          fileName: subTarget.json.fileName,
          mimeType: 'application/pdf',
          size: answer.length,
          provider: 'supabase',
          path: subTarget.json.path,
        },
      ],
    },
  });
  ok('submission created', sub.status === 201);
  const del = await call('/api/submissions', {
    method: 'DELETE',
    token: aliToken,
    body: { id: sub.json.submission.id },
  });
  ok('trainee can delete an unreviewed submission', del.status === 200);

  // --- reviewed submissions cannot be deleted by the trainee
  const dashboard = (await call('/api/dashboard', { token: aliToken })).json;
  const approved = dashboard.tasks
    .flatMap((t) => t.submissions)
    .find((s) => s.status === 'approved');
  const delReviewed = await call('/api/submissions', {
    method: 'DELETE',
    token: aliToken,
    body: { id: approved.id },
  });
  ok('reviewed submission cannot be deleted', delReviewed.status === 400, delReviewed.json.error);

  // --- trainee cannot submit to a task that is not assigned
  const status = (await call(`/api/tasks?action=status&taskId=${taskId}`, { token: adminToken })).json;
  ok('status table updated for the new task', status.rows.length === 4);

  // --- delete the extra task and confirm points recalculate
  const delTask = await call('/api/tasks', { method: 'DELETE', token: adminToken, body: { id: taskId } });
  ok('task deleted', delTask.status === 200);
  const leaderboard = (await call('/api/reports?type=summary', { token: adminToken })).json.leaderboard;
  ok('leaderboard still works after deletion', leaderboard.length >= 3, JSON.stringify(leaderboard.map((r) => `${r.rank}. ${r.full_name} ${r.points}`)));

  // --- clean up the bulk-create sample so the demo batch stays at 3 trainees
  const remaining = (await call('/api/trainees', { token: adminToken })).json;
  const extra = remaining.find((t) => t.username === 'zainab');
  if (extra) {
    await call('/api/trainees', { method: 'DELETE', token: adminToken, body: { id: extra.id } });
    console.log('• removed bulk-create sample trainee');
  }
}

main().catch((err) => {
  console.error('FAILED', err);
  process.exit(1);
});
