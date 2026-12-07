// Google Drive connection (OAuth for the Admin Officer's personal Google account)
// and "export to Google Sheets / Drive".
import supabase from './db-client.js';
import { applyCors, handleOptions } from '../server/lib/util.js';
import { logActivity, requireAdmin } from '../server/lib/auth.js';
import { setSetting } from '../server/lib/settings.js';
import {
  buildConsentUrl,
  driveStatus,
  exchangeCode,
  uploadBuffer,
} from '../server/lib/drive.js';

export default async function handler(req, res) {
  applyCors(res);
  if (handleOptions(req, res)) return;

  try {
    const action = req.query.action;

    // The OAuth callback is hit by Google in the browser, without our token.
    if (action === 'callback' && req.method === 'GET') {
      const code = req.query.code;
      const redirect = `${process.env.APP_URL || ''}/admin/settings`;
      if (!code) return res.redirect(`${redirect}?drive=error`);
      try {
        const { refreshToken, email } = await exchangeCode(String(code));
        if (refreshToken) await setSetting('drive_refresh_token', refreshToken);
        if (email) await setSetting('drive_connected_email', email);
        return res.redirect(`${redirect}?drive=connected`);
      } catch (err) {
        console.error('drive callback', err);
        return res.redirect(`${redirect}?drive=error`);
      }
    }

    const admin = await requireAdmin(req, res);
    if (!admin) return;

    if (req.method === 'GET') {
      if (action === 'start') {
        const url = buildConsentUrl(admin.id);
        return res.status(200).json({ url });
      }
      return res.status(200).json(await driveStatus());
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      if (action === 'disconnect') {
        await setSetting('drive_refresh_token', '');
        await setSetting('drive_connected_email', '');
        return res.status(200).json({ ok: true });
      }
      if (action === 'export') {
        const buffer = Buffer.from(String(body.fileBase64 || ''), 'base64');
        if (buffer.length === 0) return res.status(400).json({ error: 'Nothing to upload.' });
        const folderId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || '';
        const file = await uploadBuffer({
          buffer,
          fileName: String(body.fileName || 'internship-export.xlsx'),
          mimeType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          folderId: folderId || undefined,
          convertToSheet: Boolean(body.convertToSheet),
        });
        await logActivity({
          actorId: admin.id,
          actorName: admin.full_name,
          action: 'drive_export',
          detail: `Exported "${body.fileName}" to Google Drive`,
        });
        return res.status(200).json({
          id: file.id,
          url: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
        });
      }
      return res.status(400).json({ error: 'Unknown action.' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('drive error', err);
    return res.status(500).json({ error: err.message || 'Something went wrong.' });
  }
}

void supabase;
