import supabase from '../../api/db-client.js';

const DEFAULTS = {
  program_name: process.env.PROGRAM_NAME || 'Online Internship Program',
  batch_name: process.env.BATCH_NAME || 'Current Batch',
  admin_email: process.env.ADMIN_OFFICER_EMAIL || '',
  admin_whatsapp: process.env.ADMIN_OFFICER_WHATSAPP || '',
  admin_name: process.env.ADMIN_OFFICER_NAME || 'Admin Officer',
  drive_connected_email: '',
};

export async function getSettings() {
  const { data } = await supabase.from('settings').select('key,value');
  const map = { ...DEFAULTS };
  (data || []).forEach((row) => {
    if (row.key && row.value !== null && row.value !== undefined) map[row.key] = row.value;
  });
  return map;
}

export async function setSetting(key, value) {
  const { data: existing } = await supabase
    .from('settings')
    .select('key')
    .eq('key', key)
    .maybeSingle();
  if (existing) {
    await supabase
      .from('settings')
      .update({ value: String(value ?? ''), updated_at: new Date().toISOString() })
      .eq('key', key);
  } else {
    await supabase.from('settings').insert({ key, value: String(value ?? '') });
  }
}

/** Settings that trainees are allowed to see (WhatsApp contact + program name). */
export function publicSettings(settings) {
  return {
    program_name: settings.program_name,
    batch_name: settings.batch_name,
    admin_whatsapp: settings.admin_whatsapp,
    admin_name: settings.admin_name,
  };
}
