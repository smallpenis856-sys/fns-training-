// The app signs in with username + password only. This helper exists so the
// Google redirect fallback (used by the Design Arena preview) never leaves a
// stray popup open; the app itself has no Google sign-in button.
import supabase from './supabase';

export async function handleGoogleRedirect() {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  if (!fragment.has('google_auth_popup')) return;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) return;
  window.close();
}
