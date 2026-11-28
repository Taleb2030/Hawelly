import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const missingConfig = !url || !anonKey;
export const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '';

export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'missing', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: 'hawwili-auth',
  },
});

/** البريد الداخلي للمستخدم (A2): لا يراه أحد */
export const userEmail = (username: string) => `${username.trim().toLowerCase().split('@')[0]}@users.hawwili.app`;

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
