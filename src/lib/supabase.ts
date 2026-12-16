import { createClient } from '@supabase/supabase-js';

/**
 * Storage adapter that respects "Remember me":
 *  - remember me  → session lives in localStorage (survives closing the tab)
 *  - otherwise    → session lives in sessionStorage (ends with the tab)
 */
const REMEMBER_KEY = 'internship.remember';

function getSessionStorage() {
  try {
    return sessionStorage.getItem(REMEMBER_KEY) === '0' ? sessionStorage : localStorage;
  } catch {
    return localStorage;
  }
}

const storageAdapter = {
  getItem: (key: string) => {
    try {
      return getSessionStorage().getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string) => {
    try {
      getSessionStorage().setItem(key, value);
    } catch {
      /* ignore */
    }
  },
  removeItem: (key: string) => {
    try {
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export function setRememberMe(remember: boolean) {
  try {
    if (remember) {
      localStorage.setItem(REMEMBER_KEY, '1');
      sessionStorage.removeItem(REMEMBER_KEY);
    } else {
      sessionStorage.setItem(REMEMBER_KEY, '0');
      localStorage.removeItem(REMEMBER_KEY);
    }
  } catch {
    /* ignore */
  }
}

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  {
    auth: {
      storage: storageAdapter,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export default supabase;
