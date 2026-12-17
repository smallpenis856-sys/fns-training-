// Actor resolution + role guards. Activity logging has been removed.
// Every API route goes through requireActor / requireAdmin so that no route can
// leak another trainee's data.
import supabase from '../../api/db-client.js';

// Retained as a no-op while existing handlers are cleaned up; performs no DB writes.
export async function logActivity() {}

export async function getActor(req) {
  const header = req.headers.authorization || req.headers.Authorization || '';
  const token = String(header).replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: profile } = await supabase.from('profiles').select('id,role,username,full_name,real_email,roll_number,department,enrollment_status,officer_slot,is_deleted').eq('id', data.user.id).maybeSingle();
  if (!profile || profile.is_deleted) return null;
  return profile;
}

export async function requireActor(req, res) {
  const actor = await getActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Your session has ended. Please sign in again.'});
    return null;
  }
  return actor;
}

export async function requireAdmin(req, res) {
  const actor = await requireActor(req, res);
  if (!actor) return null;
  if (actor.role !== 'admin') {
    res.status(403).json({ error: 'This area is for the Admin Officer only.' });
    return null;
  }
  return actor;
}

export function publicProfile(p) {
  return { id: p.id, role: p.role, username: p.username, full_name: p.full_name, real_email: p.real_email || '', roll_number: p.roll_number || '', department: p.department || '', enrollment_status: p.enrollment_status || 'active', officer_slot: p.officer_slot || null };
}
