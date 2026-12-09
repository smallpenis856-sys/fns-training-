// Sign-in (username + password only), session info and sign-out.
// Usernames are mapped to a hidden email (username@internship.local) so trainees
// never see or type an email address.
import { createClient } from '@supabase/supabase-js';
import supabase from './db-client.js';
import {
  AUTH_DOMAIN,
  applyCors,
  authEmailFor,
  handleOptions,
  normalizeUsername,
} from '../server/lib/util.js';
import { getActor, logActivity, publicProfile } from '../server/lib/auth.js';
import { getSettings, publicSettings } from '../server/lib/settings.js';

const MAX_ATTEMPTS = Number(process.env.LOGIN_MAX_ATTEMPTS || 5);
const LOCK_MINUTES = Number(process.env.LOGIN_LOCK_MINUTES || 15);

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

/** Creates the Admin Officer account from env vars on a fresh deployment. */
async function ensureAdminAccount() {
  const username = normalizeUsername(process.env.ADMIN_OFFICER_USERNAME || 'admin');
  const password = process.env.ADMIN_OFFICER_PASSWORD;
  if (!password) return;
  const { data: existing } = await supabase
    .from('profiles')
    .select('id')
    .eq('username', username)
    .maybeSingle();
  if (existing) return;
  const email = authEmailFor(username);
  const { data: created, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !created?.user) return;
  await supabase.from('profiles').insert({
    id: created.user.id,
    role: 'admin',
    username,
    auth_email: email,
    real_email: process.env.ADMIN_OFFICER_EMAIL || '',
    full_name: process.env.ADMIN_OFFICER_NAME || 'Admin Officer',
  });
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    if (req.method === 'GET') {
      const actor = await getActor(req);
      if (!actor) return res.status(401).json({ error: 'Not signed in.' });
      const settings = await getSettings();
      return res.status(200).json({
        profile: publicProfile(actor),
        settings: publicSettings(settings),
        serverNow: new Date().toISOString(),
      });
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      if (body.action === 'logout') {
        const actor = await getActor(req);
        if (actor) {
          await logActivity({
            actorId: actor.id,
            actorName: actor.full_name,
            action: 'logout',
            detail: `${actor.username} signed out`,
          });
        }
        return res.status(200).json({ ok: true });
      }

      const username = normalizeUsername(body.username);
      const password = String(body.password || '');
      if (!username || !password) {
        return res.status(400).json({ error: 'Please enter your username and password.' });
      }

      await ensureAdminAccount();

      const since = new Date(Date.now() - LOCK_MINUTES * 60000).toISOString();
      const { data: fails } = await supabase
        .from('login_attempts')
        .select('id,created_at')
        .eq('username', username)
        .eq('succeeded', false)
        .gte('created_at', since)
        .order('created_at', { ascending: false });

      if ((fails || []).length >= MAX_ATTEMPTS) {
        const last = new Date(fails[0].created_at).getTime();
        const minutes = Math.max(1, Math.ceil((last + LOCK_MINUTES * 60000 - Date.now()) / 60000));
        return res.status(429).json({
          error: `Too many failed attempts. Please try again in ${minutes} minute${
            minutes === 1 ? '' : 's'
          }.`,
          lockMinutes: minutes,
        });
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('username', username)
        .maybeSingle();

      const email = profile?.auth_email || `${username}@${AUTH_DOMAIN}`;
      const { data, error } = await anonClient().auth.signInWithPassword({ email, password });

      if (error || !data?.session) {
        await supabase.from('login_attempts').insert({ username, succeeded: false });
        const count = (fails || []).length + 1;
        const remaining = Math.max(0, MAX_ATTEMPTS - count);
        if (remaining === 0) {
          await logActivity({
            actorId: profile?.id || null,
            actorName: username,
            action: 'lockout',
            detail: `Sign-in locked for ${LOCK_MINUTES} minutes after ${MAX_ATTEMPTS} failed attempts`,
          });
        }
        return res.status(401).json({
          error:
            remaining === 0
              ? `Too many failed attempts. Please try again in ${LOCK_MINUTES} minutes.`
              : `Incorrect username or password. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`,
          remaining,
        });
      }

      if (!profile || profile.is_deleted) {
        return res.status(403).json({
          error: 'This account is no longer active. Please contact your Admin Officer.',
        });
      }

      await supabase.from('login_attempts').insert({ username, succeeded: true });

      await supabase
        .from('login_attempts')
        .delete()
        .eq('username', username)
        .eq('succeeded', false);

      await logActivity({
        actorId: profile.id,
        actorName: profile.full_name,
        action: 'login',
        detail: `${profile.role === 'admin' ? 'Admin Officer' : 'Trainee'} ${profile.username} signed in`,
      });

      return res.status(200).json({
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_in: data.session.expires_in,
        },
        profile: publicProfile(profile),
      });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('auth error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
