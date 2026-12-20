// Trainee account management — Admin Officer only.
// No public signup: every trainee account is created here.
import supabase from './db-client.js';
import { applyCors, handleOptions, isValidEmail, isValidUsername, normalizeUsername, randomPassword, authEmailFor } from '../server/lib/util.js';
import { logActivity, requireAdmin } from '../server/lib/auth.js';
import { decryptSecret, encryptSecret } from '../server/lib/crypto.js';

async function usernameTaken(username, exceptId = null) {
  const { data } = await supabase
    .from('profiles')
    .select('id')
    .eq('username', username)
    .maybeSingle();
  if (!data) return false;
  return data.id !== exceptId;
}

async function createTrainee({ fullName, realEmail, username, password, rollNumber = '', batch = '', department = '', isLahore = false }) {
  const authEmail = authEmailFor(username);
  const { data: created, error } = await supabase.auth.admin.createUser({
    email: authEmail,
    password,
    email_confirm: true,
  });
  if (error || !created?.user) {
    throw new Error(error?.message || 'Could not create the login account.');
  }
  const { error: profileError } = await supabase.from('profiles').insert({
    id: created.user.id,
    role: 'trainee',
    username,
    auth_email: authEmail,
    real_email: realEmail,
    full_name: fullName,
    roll_number: rollNumber,
    batch,
    department,
    is_lahore: Boolean(isLahore),
  });
  if (profileError) {
    await supabase.auth.admin.deleteUser(created.user.id);
    throw new Error(profileError.message);
  }
  await supabase.from('credentials').insert({
    profile_id: created.user.id,
    encrypted_password: encryptSecret(password),
  });
  return { id: created.user.id, full_name: fullName, real_email: realEmail, username, roll_number: rollNumber, batch, department };
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const action = req.query.action;

    if (req.method === 'GET') {
      if (action === 'password') {
        const id = req.query.id;
        const { data } = await supabase
          .from('credentials')
          .select('encrypted_password')
          .eq('profile_id', id)
          .maybeSingle();
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'password_shown',
          detail: `Showed the password of a trainee account`,
        });
        return res.status(200).json({ password: decryptSecret(data?.encrypted_password) });
      }

      if (action === 'marks') {
        const [{ data: trainees, error: traineeError }, { data: marks, error: marksError }] = await Promise.all([
          supabase.from('profiles').select('id,full_name,roll_number').eq('role', 'trainee').eq('enrollment_status', 'active').eq('is_deleted', false).eq('is_hidden', false).order('full_name', { ascending: true }),
          supabase.from('weekly_marks').select('trainee_id,week,task_marks,session_marks,debate_marks'),
        ]);
        if (traineeError) throw traineeError;
        if (marksError) throw marksError;
        return res.status(200).json({ trainees: trainees || [], marks: marks || [] });
      }

      const q = String(req.query.q || '').trim();
      let query = supabase
        .from('profiles')
        .select('id,full_name,username,real_email,roll_number,batch,department,enrollment_status,created_at,is_deleted,is_lahore')
        .eq('role', 'trainee')
        .eq('is_hidden', false);
      if (req.query.include_removed !== 'true') query = query.eq('is_deleted', false);
      query = query.order('full_name', { ascending: true });
      if (q) query = query.ilike('full_name', `%${q}%`);
      const { data: trainees, error } = await query;
      if (error) throw error;

      const ids = (trainees || []).map((t) => t.id);
      const { data: subs } = ids.length
        ? await supabase
            .from('submissions')
            .select('trainee_id,status')
            .in('trainee_id', ids)
        : { data: [] };
      const counts = new Map();
      (subs || []).forEach((s) => {
        const c = counts.get(s.trainee_id) || { submitted: 0, approved: 0, rejected: 0 };
        if (s.status === 'approved' || s.status === 'graded') c.approved += 1;
        else if (s.status === 'rejected') c.rejected += 1;
        else c.submitted += 1;
        counts.set(s.trainee_id, c);
      });

      return res.status(200).json(
        (trainees || []).map((t) => ({
          ...t,
          stats: counts.get(t.id) || { submitted: 0, approved: 0, rejected: 0 },
        }))
      );
    }

    if (req.method === 'POST') {
      const body = req.body || {};

      if (action === 'marks') {
        const body = req.body || {};
        const traineeId = String(body.traineeId || '');
        const week = Number(body.week);
        const field = String(body.field || '');
        const ranges = { task_marks: [0, 10], session_marks: [0, 5], debate_marks: [0, 10] };
        if (!traineeId || !Number.isInteger(week) || week < 1 || week > 6 || !(field in ranges)) {
          return res.status(400).json({ error: 'Invalid marks entry.' });
        }
        if (field === 'debate_marks' && week !== 6) {
          return res.status(400).json({ error: 'Debate marks are only for Week 6.' });
        }
        const value = Number(body.value);
        const [min, max] = ranges[field];
        if (!Number.isInteger(value) || value < min || value > max) {
          return res.status(400).json({ error: `Marks must be a whole number between ${min} and ${max}.` });
        }
        const { data: trainee } = await supabase.from('profiles').select('id').eq('id', traineeId).eq('role', 'trainee').eq('enrollment_status', 'active').eq('is_deleted', false).eq('is_hidden', false).maybeSingle();
        if (!trainee) return res.status(404).json({ error: 'Trainee not found.' });
        const { data: existing } = await supabase.from('weekly_marks').select('task_marks,session_marks,debate_marks').eq('trainee_id', traineeId).eq('week', week).maybeSingle();
        const row = {
          trainee_id: traineeId,
          week,
          task_marks: existing?.task_marks ?? 0,
          session_marks: existing?.session_marks ?? 0,
          debate_marks: existing?.debate_marks ?? null,
          [field]: value,
          updated_by: admin.id,
          updated_at: new Date().toISOString(),
        };
        const { data: saved, error } = await supabase.from('weekly_marks').upsert(row, { onConflict: 'trainee_id,week' }).select('trainee_id,week,task_marks,session_marks,debate_marks').single();
        if (error) throw error;
        return res.status(200).json({ ok: true, mark: saved });
      }

      if (action === 'bulk') {
        const rows = Array.isArray(body.rows) ? body.rows : [];
        const created = [];
        const errors = [];
        const seen = new Set();
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i] || {};
          const fullName = String(row.name || '').trim();
          const realEmail = String(row.email || '').trim().toLowerCase();
          const username = normalizeUsername(row.username);
          const password = String(row.password || '').trim() || randomPassword(8);
          const label = `Row ${i + 2}`;
          if (!fullName) {
            errors.push({ row: label, name: fullName, reason: 'Name is missing' });
            continue;
          }
          if (!isValidEmail(realEmail)) {
            errors.push({ row: label, name: fullName, reason: `Invalid email "${row.email || ''}"` });
            continue;
          }
          if (!isValidUsername(username)) {
            errors.push({
              row: label,
              name: fullName,
              reason: `Invalid username "${row.username || ''}" (3-32 letters, numbers, . _ -)`,
            });
            continue;
          }
          if (seen.has(username)) {
            errors.push({ row: label, name: fullName, reason: `Duplicate username "${username}" in file` });
            continue;
          }
          if (password.length < 6) {
            errors.push({ row: label, name: fullName, reason: 'Password must be at least 6 characters' });
            continue;
          }
          if (await usernameTaken(username)) {
            errors.push({ row: label, name: fullName, reason: `Username "${username}" already exists` });
            continue;
          }
          seen.add(username);
          try {
            const trainee = await createTrainee({ fullName, realEmail, username, password, rollNumber: String(row.roll_number || '').trim(), batch: String(row.batch || row.section || '').trim(), department: String(row.department || '').trim() });
            created.push({ ...trainee, password });
          } catch (err) {
            errors.push({ row: label, name: fullName, reason: err.message });
          }
        }
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'bulk_create',
          detail: `Bulk create: ${created.length} trainee account(s) created, ${errors.length} row(s) rejected`,
        });
        return res.status(200).json({ created, errors });
      }

      const fullName = String(body.full_name || '').trim();
      const realEmail = String(body.real_email || '').trim().toLowerCase();
      const username = normalizeUsername(body.username);
      const password = String(body.password || '').trim() || randomPassword(8);

      if (!fullName) return res.status(400).json({ error: 'Trainee name is required.' });
      if (!isValidEmail(realEmail)) return res.status(400).json({ error: 'Please enter a valid email address.' });
      if (!isValidUsername(username)) {
        return res.status(400).json({
          error: 'Username must be 3-32 characters using letters, numbers, dot, dash or underscore.',
        });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      if (await usernameTaken(username)) {
        return res.status(400).json({ error: `Username "${username}" is already taken.` });
      }

      const trainee = await createTrainee({ fullName, realEmail, username, password, rollNumber: String(body.roll_number || '').trim(), batch: String(body.batch || body.section || '').trim(), department: String(body.department || '').trim(), isLahore: body.is_lahore === true });
      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'trainee_created',
        detail: `Created trainee account ${username} (${fullName})`,
      });
      return res.status(201).json({ trainee: { ...trainee, password } });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const id = body.id;
      if (!id) return res.status(400).json({ error: 'Missing trainee id.' });
      if (body.is_lahore !== undefined && body.enrollment_status === undefined && body.full_name === undefined) {
        const { data: profile } = await supabase.from('profiles').select('id,role').eq('id', id).maybeSingle();
        if (!profile || profile.role !== 'trainee') return res.status(404).json({ error: 'Trainee not found.' });
        const { error } = await supabase.from('profiles').update({ is_lahore: Boolean(body.is_lahore), updated_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
        return res.status(200).json({ ok: true });
      }
      if (body.enrollment_status !== undefined) {
        if (!['active', 'left', 'removed'].includes(body.enrollment_status)) return res.status(400).json({ error: 'Invalid trainee status.' });
        const { data: profile } = await supabase.from('profiles').select('id,role').eq('id', id).maybeSingle();
        if (!profile || profile.role !== 'trainee') return res.status(404).json({ error: 'Trainee not found.' });
        const { error } = await supabase.from('profiles').update({ enrollment_status: body.enrollment_status, updated_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
        return res.status(200).json({ ok: true });
      }
      const { data: existing } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
      if (!existing || existing.role !== 'trainee' || existing.is_deleted) {
        return res.status(404).json({ error: 'Trainee not found.' });
      }
      const fullName = String(body.full_name || existing.full_name).trim();
      const realEmail = String(body.real_email || existing.real_email).trim().toLowerCase();
      const username = body.username ? normalizeUsername(body.username) : existing.username;
      const password = String(body.password || '').trim();

      if (!fullName) return res.status(400).json({ error: 'Trainee name is required.' });
      if (!isValidEmail(realEmail)) return res.status(400).json({ error: 'Please enter a valid email address.' });
      if (!isValidUsername(username)) return res.status(400).json({ error: 'Invalid username.' });
      if (username !== existing.username && (await usernameTaken(username, id))) {
        return res.status(400).json({ error: `Username "${username}" is already taken.` });
      }
      if (password && password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      const authUpdates = {};
      if (username !== existing.username) authUpdates.email = authEmailFor(username);
      if (password) authUpdates.password = password;
      if (Object.keys(authUpdates).length > 0) {
        const { error } = await supabase.auth.admin.updateUserById(id, authUpdates);
        if (error) {
          if (/user not found/i.test(error.message || '')) {
            return res.status(409).json({
              error:
                'Supabase Auth could not find the linked login account, so no changes were saved. Check that Vercel’s SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL belong to the same Supabase project, then redeploy.',
            });
          }
          return res.status(400).json({ error: error.message });
        }
      }

      await supabase
        .from('profiles')
        .update({
          full_name: fullName,
          real_email: realEmail,
          roll_number: String(body.roll_number ?? existing.roll_number ?? '').trim(),
          batch: String(body.batch ?? existing.batch ?? body.section ?? existing.section ?? '').trim(),
          department: String(body.department ?? existing.department ?? '').trim(),
          is_lahore: body.is_lahore === undefined ? existing.is_lahore === true : body.is_lahore === true,
          username,
          auth_email: authEmailFor(username),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      if (password) {
        const { data: cred } = await supabase
          .from('credentials')
          .select('profile_id')
          .eq('profile_id', id)
          .maybeSingle();
        if (cred) {
          await supabase
            .from('credentials')
            .update({ encrypted_password: encryptSecret(password), updated_at: new Date().toISOString() })
            .eq('profile_id', id);
        } else {
          await supabase
            .from('credentials')
            .insert({ profile_id: id, encrypted_password: encryptSecret(password) });
        }
      }

      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'trainee_updated',
        detail: `Updated trainee account ${username} (${fullName})`,
      });
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id || req.query.id;
      if (!id) return res.status(400).json({ error: 'Missing trainee id.' });
      const { data: existing } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
      if (!existing || existing.role !== 'trainee') {
        return res.status(404).json({ error: 'Trainee not found.' });
      }
      // Remove the login account and the leaderboard entry, but keep the
      // historical submissions, attendance and points for reports.
      await supabase.auth.admin.deleteUser(id).catch(() => {});
      await supabase.from('credentials').delete().eq('profile_id', id);
      const freed = `deleted_${String(id).slice(0, 8)}`;
      await supabase
        .from('profiles')
        .update({
          is_deleted: true,
          deleted_at: new Date().toISOString(),
          username: freed,
          auth_email: `${freed}@internship.local`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'trainee_deleted',
        detail: `Deleted trainee account ${existing.username} (${existing.full_name}); history kept for reports`,
      });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('trainees error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
