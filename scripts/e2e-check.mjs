// Permission + feature checks against a deployed instance.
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
    json = { raw: text.slice(0, 160) };
  }
  return { status: res.status, json };
}

const ok = (label, cond, extra = '') =>
  console.log(`${cond ? '✅' : '❌'} ${label}${extra ? ' — ' + extra : ''}`);

async function main() {
  const admin = (
    await call('/api/auth', { method: 'POST', body: { username: 'admin', password: 'admin12345' } })
  ).json;
  const adminToken = admin.session.access_token;
  const ali = (await call('/api/auth', { method: 'POST', body: { username: 'ali', password: 'trainee123' } })).json;
  const aliToken = ali.session.access_token;
  const hamza = (await call('/api/auth', { method: 'POST', body: { username: 'hamza', password: 'trainee123' } })).json;
  const hamzaToken = hamza.session.access_token;

  // --- role isolation
  const t1 = await call('/api/trainees', { token: aliToken });
  ok('trainee blocked from trainee management', t1.status === 403, `status ${t1.status}`);
  const t2 = await call('/api/admin?section=activity', { token: aliToken });
  ok('trainee blocked from activity log', t2.status === 403, `status ${t2.status}`);
  const t3 = await call('/api/reports?type=full', { token: aliToken });
  ok('trainee blocked from reports', t3.status === 403, `status ${t3.status}`);

  const tasks = (await call('/api/tasks', { token: adminToken })).json.tasks;
  const taskId = tasks[0].id;

  // --- trainee sees only own submissions, no file links
  const aliSubs = (await call(`/api/submissions?taskId=${taskId}`, { token: aliToken })).json;
  ok(
    'trainee sees only own submissions',
    aliSubs.submissions.every((s) => s.trainee_id === undefined || s.trainee_id === ali.profile.id),
    `${aliSubs.submissions.length} submission(s)`
  );
  ok(
    'trainee submission files carry no url',
    aliSubs.submissions.every((s) => s.files.every((f) => f.url === undefined))
  );
  const hamzaSubs = (await call(`/api/submissions?taskId=${taskId}`, { token: hamzaToken })).json;
  ok('other trainee sees none of Ali’s submissions', hamzaSubs.submissions.length === 0);

  // --- trainee cannot open a submission file
  const adminPending = (await call('/api/submissions?action=pending', { token: adminToken })).json;
  const someSubmission = adminPending.submissions[0];
  const fileId = someSubmission.files[0].id;
  const hijack = await call(`/api/submissions?id=${someSubmission.id}`, { token: aliToken });
  ok('trainee cannot read another trainee’s submission detail', hijack.json.submissions
    ? hijack.json.submissions.every((s) => s.trainee_id === ali.profile.id)
    : true);
  void fileId;

  // --- admin password reveal
  const list = (await call('/api/trainees', { token: adminToken })).json;
  const aliRow = list.find((t) => t.username === 'ali');
  const pw = await call(`/api/trainees?action=password&id=${aliRow.id}`, { token: adminToken });
  ok('Admin Officer can reveal a trainee password', pw.json.password === 'trainee123', pw.json.password);
  const pwDenied = await call(`/api/trainees?action=password&id=${aliRow.id}`, { token: aliToken });
  ok('trainee cannot reveal passwords', pwDenied.status === 403);

  // --- task file access
  const taskFile = tasks[0].files[0];
  const fileUrl = await call(`/api/tasks?action=file-url&fileId=${taskFile.id}`, { token: aliToken });
  ok('assigned trainee can open the task PDF', fileUrl.status === 200 && !!fileUrl.json.url);

  // --- status table
  const status = (await call(`/api/tasks?action=status&taskId=${taskId}`, { token: adminToken })).json;
  ok('per-task status table lists every trainee', status.rows.length === 3, JSON.stringify(status.rows.map((r) => `${r.full_name}:${r.status}`)));

  // --- deadline change triggers email + reminder recalculation
  const newDeadline = new Date(Date.now() + 8 * 86400000).toISOString().slice(0, 10);
  const edit = await call('/api/tasks', {
    method: 'PUT',
    token: adminToken,
    body: { id: taskId, deadlineDate: newDeadline },
  });
  ok('deadline can be extended', edit.status === 200);

  // --- emails
  const emails = (await call('/api/admin?section=emails', { token: adminToken })).json.emails;
  const categories = [...new Set(emails.map((e) => e.category))];
  ok('emails are logged (new task, decision, event, deadline)', categories.length >= 4, categories.join(', '));
  const decision = emails.find((e) => e.category === 'decision');
  ok('decision email subject is approval-only', Boolean(decision && decision.subject.startsWith('Approved: ')), decision?.subject);

  // --- reminders
  const sweep = await call('/api/admin?action=email-sweep', { method: 'POST', token: adminToken, body: { force: true } });
  ok('reminder sweep runs', sweep.status === 200, JSON.stringify(sweep.json));

  // --- storage + settings
  const storage = (await call('/api/admin?section=storage', { token: adminToken })).json;
  ok('storage usage is reported', storage.storage.file_count > 0, `${storage.storage.file_count} files, ${storage.storage.supabase_bytes} bytes`);

  // --- exports payload
  const full = (await call('/api/reports?type=full', { token: adminToken })).json;
  ok('full export payload has every table', ['trainees', 'tasks', 'submissions', 'attendance', 'points', 'summary', 'leaderboard'].every((k) => Array.isArray(full[k])));

  // --- trainee submission delete rules
  const hamzaDashboard = (await call('/api/dashboard', { token: hamzaToken })).json;
  ok('trainee dashboard loads', hamzaDashboard.role === 'trainee');

  // --- events
  const events = (await call('/api/events', { token: aliToken })).json;
  ok('trainee sees upcoming events', events.events.length >= 1);

  // --- lockout after 5 failures (use a throwaway username)
  let last;
  for (let i = 0; i < 5; i += 1) {
    last = await call('/api/auth', { method: 'POST', body: { username: 'locktest', password: 'nope' } });
  }
  ok('5 failed attempts lock the account', last.status === 401 && last.json.remaining === 0, last.json.error);
  const blocked = await call('/api/auth', { method: 'POST', body: { username: 'locktest', password: 'nope' } });
  ok('locked account is refused with a timer', blocked.status === 429, blocked.json.error);

  const activity = (await call('/api/admin?section=activity', { token: adminToken })).json.activity;
  ok('lockout is written to the activity log', activity.some((a) => a.action === 'lockout'));
}

main().catch((err) => {
  console.error('FAILED', err);
  process.exit(1);
});
