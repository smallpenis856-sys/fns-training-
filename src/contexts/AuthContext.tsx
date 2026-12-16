import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import supabase, { setRememberMe } from '../lib/supabase';
import { apiGet, apiSend } from '../lib/api';
import type { Profile, PublicSettings } from '../lib/types';

interface AuthValue {
  session: Session | null;
  profile: Profile | null;
  settings: PublicSettings | null;
  loading: boolean;
  login: (username: string, password: string, remember: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthValue>({
  session: null,
  profile: null,
  settings: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
  refresh: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    try {
      const data = await apiGet<{ profile: Profile; settings: PublicSettings }>('/api/auth');
      setProfile(data.profile);
      setSettings(data.settings);
    } catch {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) await loadProfile();
      setLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) setProfile(null);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const login = useCallback(
    async (username: string, password: string, remember: boolean) => {
      const data = await apiSend<{
        session: { access_token: string; refresh_token: string };
        profile: Profile;
      }>('/api/auth', 'POST', { username, password });
      setRememberMe(remember);
      const { error } = await supabase.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
      if (error) throw new Error(error.message);
      setProfile(data.profile);
      await loadProfile();
    },
    [loadProfile]
  );

  const logout = useCallback(async () => {
    try {
      await apiSend('/api/auth', 'POST', { action: 'logout' });
    } catch {
      /* ignore */
    }
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
  }, []);

  const refresh = useCallback(async () => {
    await loadProfile();
  }, [loadProfile]);

  return (
    <AuthContext.Provider
      value={{ session, profile, settings, loading, login, logout, refresh }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
