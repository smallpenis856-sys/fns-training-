// Gallery photos: metadata in public.gallery_photos, image bytes in the
// task-files storage bucket under gallery/ (same pattern as event images).
import supabase from './db-client.js';
import { applyCors, handleOptions, BUCKET_TASKS } from '../server/lib/util.js';
import { getActor, requireAdmin, logActivity } from '../server/lib/auth.js';
import { createGalleryUploadTarget } from '../server/lib/upload.js';

export const CATEGORIES = ['events', 'tasks', 'debates', 'sessions'];

async function signedViewUrl(path) {
  const { data, error } = await supabase.storage.from(BUCKET_TASKS).createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

function validCategory(value) {
  return CATEGORIES.includes(value);
}

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });

    if (req.method === 'GET') {
      const { data: photos, error } = await supabase
        .from('gallery_photos')
        .select('id,title,caption,category,storage_path,file_name,mime_type,size_bytes,created_at')
        .order('created_at', { ascending: false });
      if (error) throw error;
      const likeCounts = new Map();
      const likedByMe = new Set();
      try {
        const { data: likes, error: likesError } = await supabase.from('gallery_photo_likes').select('photo_id,user_id');
        if (!likesError) {
          for (const like of likes || []) {
            likeCounts.set(like.photo_id, (likeCounts.get(like.photo_id) || 0) + 1);
            if (like.user_id === actor.id) likedByMe.add(like.photo_id);
          }
        }
      } catch { /* Likes table not ready yet; gallery still loads with zero counts. */ }
      const withUrls = await Promise.all((photos || []).map(async (photo) => ({
        id: photo.id,
        title: photo.title,
        caption: photo.caption,
        category: photo.category,
        file_name: photo.file_name,
        mime_type: photo.mime_type,
        created_at: photo.created_at,
        like_count: likeCounts.get(photo.id) || 0,
        liked_by_me: likedByMe.has(photo.id),
        url: await signedViewUrl(photo.storage_path).catch(() => ''),
      })));
      return res.status(200).json({ photos: withUrls });
    }

    if (req.method === 'POST') {
      if (req.query.action === 'like') {
        const photoId = Number((req.body || {}).photoId);
        if (!Number.isInteger(photoId)) return res.status(400).json({ error: 'Choose a valid photo.' });
        const { data: photo } = await supabase.from('gallery_photos').select('id').eq('id', photoId).maybeSingle();
        if (!photo) return res.status(404).json({ error: 'Photo not found.' });
        const { data: existingLike } = await supabase.from('gallery_photo_likes').select('photo_id').eq('photo_id', photoId).eq('user_id', actor.id).maybeSingle();
        let liked;
        if (existingLike) {
          const { error } = await supabase.from('gallery_photo_likes').delete().eq('photo_id', photoId).eq('user_id', actor.id);
          if (error) throw error;
          liked = false;
        } else {
          const { error } = await supabase.from('gallery_photo_likes').insert({ photo_id: photoId, user_id: actor.id });
          if (error && error.code !== '23505') throw error;
          liked = true;
        }
        const { count } = await supabase.from('gallery_photo_likes').select('*', { count: 'exact', head: true }).eq('photo_id', photoId);
        return res.status(200).json({ liked, like_count: count || 0 });
      }
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const body = req.body || {};

      if (req.query.action === 'upload-target') {
        return res.status(200).json(await createGalleryUploadTarget(body));
      }

      const title = String(body.title || '').trim();
      const caption = String(body.caption || '').trim().slice(0, 500);
      const category = String(body.category || '');
      const items = Array.isArray(body.photos) ? body.photos : [];
      if (!title) return res.status(400).json({ error: 'Please give the photo a title.' });
      if (!validCategory(category)) return res.status(400).json({ error: 'Choose a valid category.' });
      if (items.length < 1 || items.length > 50) return res.status(400).json({ error: 'Add at least one photo.' });
      for (const item of items) {
        const path = String(item?.path || '');
        if (!path.startsWith('gallery/')) return res.status(400).json({ error: 'Please upload the photos first.' });
      }

      const { data: saved, error } = await supabase
        .from('gallery_photos')
        .insert(items.map((item) => ({
          title,
          caption,
          category,
          storage_path: String(item.path),
          file_name: String(item.fileName || '').slice(0, 200),
          mime_type: String(item.mimeType || 'image/jpeg').slice(0, 100),
          size_bytes: Math.max(0, Number(item.size || 0)),
          created_by: admin.id,
        })))
        .select('id,title,caption,category,storage_path,file_name,mime_type,size_bytes,created_at');
      if (error) throw error;

      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'gallery_photos_added',
        detail: `Added ${saved.length} photo(s) to the ${category} gallery`,
      });
      return res.status(201).json({ photos: saved });
    }

    if (req.method === 'PUT') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const body = req.body || {};
      const id = Number(body.id);
      if (!Number.isInteger(id)) return res.status(400).json({ error: 'Choose a valid photo.' });
      const title = String(body.title || '').trim();
      const caption = String(body.caption || '').trim().slice(0, 500);
      const category = String(body.category || '');
      if (!title) return res.status(400).json({ error: 'Please give the photo a title.' });
      if (!validCategory(category)) return res.status(400).json({ error: 'Choose a valid category.' });

      const { data: updated, error } = await supabase
        .from('gallery_photos')
        .update({ title, caption, category, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('id,title,caption,category,storage_path,file_name,mime_type,size_bytes,created_at')
        .maybeSingle();
      if (error) throw error;
      if (!updated) return res.status(404).json({ error: 'Photo not found.' });
      return res.status(200).json({ photo: updated });
    }

    if (req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const body = req.body || {};
      const id = Number(body.id);
      if (!Number.isInteger(id)) return res.status(400).json({ error: 'Choose a valid photo.' });

      const { data: existing } = await supabase
        .from('gallery_photos')
        .select('id,storage_path')
        .eq('id', id)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Photo not found.' });

      const { error } = await supabase.from('gallery_photos').delete().eq('id', id);
      if (error) throw error;
      await supabase.storage.from(BUCKET_TASKS).remove([existing.storage_path]).catch(() => {});
      await logActivity({
        actorId: admin.id,
        actorName: admin.full_name,
        action: 'gallery_photo_deleted',
        detail: 'Deleted a gallery photo',
      });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    console.error('gallery error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}
