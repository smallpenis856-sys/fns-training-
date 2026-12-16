import supabase from './db-client.js';
import { applyCors, handleOptions } from '../server/lib/util.js';
import { requireAdmin } from '../server/lib/auth.js';

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const eventId = Number(req.body?.eventId);
    if (!Number.isInteger(eventId)) return res.status(400).json({ error: 'Choose a valid announcement.' });
    const { data, error } = await supabase.from('events').update({ is_pinned: Boolean(req.body?.isPinned) }).eq('id', eventId).eq('type', 'announcement').select('id,is_pinned').single();
    if (error) throw error;
    return res.status(200).json({ event: data });
  } catch (error) {
    console.error('Announcement pin error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Could not update announcement pin.' });
  }
}
