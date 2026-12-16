// End-to-end smoke test + demo seeding against a deployed instance.
// Usage: node scripts/e2e-seed.mjs https://your-deployment.vercel.app
const BASE = process.argv[2] || 'http://localhost:3000';

function buildPdf(title, lines) {
  const content = [
    'BT /F1 20 Tf 56 770 Td (' + title.replace(/[()\\]/g, '') + ') Tj ET',
    ...lines.map(
      (line, index) =>
        `BT /F1 12 Tf 56 ${730 - index * 26} Td (${line.replace(/[()\\]/g, '')}) Tj ET`
    ),
  ].join('\n');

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
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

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
  if (!res.ok) {
    throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
  }
  return json;
}

async function putFile(url, buffer, contentType) {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': contentType, 'x-upsert': 'true' },
    body: buffer,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`upload failed ${res.status}: ${text.slice(0, 300)}`);
  }
}

const log = (...args) => console.log('•', ...args);

async function main() {
  // 1. Admin Officer signs in
  const adminAuth = await call('/api/auth', {
    method: 'POST',
    body: { username: 'admin', password: 'admin12345' },
  });
  const adminToken = adminAuth.session.access_token;
  log('Admin Officer signed in');

  // 2. Create three sample trainees
  const trainees = [
    { full_name: 'Ali Khan', real_email: 'ali@example.com', username: 'ali', password: 'trainee123' },
    { full_name: 'Sara Ahmed', real_email: 'sara@example.com', username: 'sara', password: 'trainee123' },
    { full_name: 'Hamza Tariq', real_email: 'hamza@example.com', username: 'hamza', password: 'trainee123' },
  ];
  const existing = await call('/api/trainees', { token: adminToken });
  const have = new Set(existing.map((t) => t.username));
  for (const trainee of trainees) {
    if (have.has(trainee.username)) continue;
    await call('/api/trainees', { method: 'POST', token: adminToken, body: trainee });
    log('created trainee', trainee.username);
  }

  // 3. Upload the task PDF and create the weekly task
  const pdf = buildPdf('Week 1 Task - Personal Introduction', [
    'Instructions:',
    '1. Read the task carefully.',
    '2. Complete every field in this form.',
    '3. Export as PDF and upload it in the app.',
    'Name: ____________________________',
    'Date: ____________________________',
    'Your answer:',
    '',
    '',
    '',
  ]);
  const target = await call('/api/tasks?action=upload-target', {
    method: 'POST',
    token: adminToken,
    body: {
      taskId: null,
      fileName: 'Week-1-Task-Form.pdf',
      mimeType: 'application/pdf',
      size: pdf.length,
    },
  });
  await putFile(target.signedUrl, pdf, 'application/pdf');
  log('task PDF uploaded');

  const deadline = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const created = await call('/api/tasks', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'Week 1 — Personal Introduction',
      description:
        'Fill in the attached PDF form, export it as a PDF and upload it here. You may also attach a short video introducing yourself.',
      deadlineDate: deadline,
      files: [
        {
          file_name: target.fileName,
          path: target.path,
          mime_type: 'application/pdf',
          size: pdf.length,
        },
      ],
      assignTo: 'all',
    },
  });
  const taskId = created.task.id;
  log('task created', taskId, 'deadline', deadline);

  // 4. Trainee Ali submits work
  const aliAuth = await call('/api/auth', {
    method: 'POST',
    body: { username: 'ali', password: 'trainee123' },
  });
  const aliToken = aliAuth.session.access_token;
  const answer = buildPdf('Ali Khan - Week 1 Answer', [
    'Name: Ali Khan',
    'Date: ' + new Date().toISOString().slice(0, 10),
    'My answer:',
    'I am a final year computer science student.',
    'I want to learn practical web development.',
  ]);
  const subTarget = await call('/api/submissions?action=upload-target', {
    method: 'POST',
    token: aliToken,
    body: {
      taskId,
      fileName: 'Ali-Khan-Week1.pdf',
      mimeType: 'application/pdf',
      size: answer.length,
    },
  });
  await putFile(subTarget.signedUrl, answer, 'application/pdf');
  const submission = await call('/api/submissions', {
    method: 'POST',
    token: aliToken,
    body: {
      taskId,
      note: 'Done! I also added a short introduction inside the PDF.',
      files: [
        {
          fileName: subTarget.fileName,
          mimeType: 'application/pdf',
          size: answer.length,
          provider: 'supabase',
          path: subTarget.path,
        },
      ],
    },
  });
  log('Ali submitted', submission.submission.id);

  // 5. Trainee Sara submits work (stays pending for the review queue)
  const saraAuth = await call('/api/auth', {
    method: 'POST',
    body: { username: 'sara', password: 'trainee123' },
  });
  const saraAnswer = buildPdf('Sara Ahmed - Week 1 Answer', [
    'Name: Sara Ahmed',
    'My answer:',
    'I am studying business administration.',
  ]);
  const saraTarget = await call('/api/submissions?action=upload-target', {
    method: 'POST',
    token: saraAuth.session.access_token,
    body: {
      taskId,
      fileName: 'Sara-Ahmed-Week1.pdf',
      mimeType: 'application/pdf',
      size: saraAnswer.length,
    },
  });
  await putFile(saraTarget.signedUrl, saraAnswer, 'application/pdf');
  await call('/api/submissions', {
    method: 'POST',
    token: saraAuth.session.access_token,
    body: {
      taskId,
      note: 'Here is my form.',
      files: [
        {
          fileName: saraTarget.fileName,
          mimeType: 'application/pdf',
          size: saraAnswer.length,
          provider: 'supabase',
          path: saraTarget.path,
        },
      ],
    },
  });
  log('Sara submitted');

  // 6. Admin Officer reviews Ali's work
  await call('/api/submissions?action=review', {
    method: 'POST',
    token: adminToken,
    body: {
      submissionId: submission.submission.id,
      decision: 'approved',
      grade: 'A',
      feedback: 'Clear, complete and submitted early. Great start, Ali!',
    },
  });
  log('Ali approved with grade A');

  // 7. Event + attendance
  const eventStart = new Date(Date.now() + 2 * 86400000);
  eventStart.setUTCHours(10, 0, 0, 0);
  const event = await call('/api/events', {
    method: 'POST',
    token: adminToken,
    body: {
      type: 'learning_session',
      title: 'How to present your work',
      startsAt: eventStart.toISOString(),
      message: 'Join 5 minutes early. Bring one question you want answered.',
    },
  });
  const allTrainees = await call('/api/trainees', { token: adminToken });
  await call('/api/events?action=attendance', {
    method: 'POST',
    token: adminToken,
    body: {
      eventId: event.event.id,
      records: allTrainees.map((t, index) => ({
        trainee_id: t.id,
        status: index === 2 ? 'absent' : 'present',
      })),
    },
  });
  log('event created and attendance marked');

  // 8. Verify dashboards
  const traineeView = await call('/api/dashboard', { token: aliToken });
  const adminView = await call('/api/dashboard', { token: adminToken });
  console.log('\nTrainee view:', {
    tasks: traineeView.tasks.length,
    progress: traineeView.progress,
    leaderboard: traineeView.leaderboard,
  });
  console.log('Admin view counts:', adminView.counts);
  const pending = await call('/api/submissions?action=pending', { token: adminToken });
  console.log('Pending review queue:', pending.submissions.length);
  const report = await call('/api/reports?type=summary', { token: adminToken });
  console.log(
    'Summary:',
    report.summary.map((s) => `${s.full_name}: ${s.total_points} pts`)
  );
}

main().catch((err) => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
