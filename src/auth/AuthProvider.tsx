// الجلسة + الملف الشخصي للمستخدم.
// الدخول بالبريد أو باسم المستخدم. من سجّل باسم المستخدم فقط بريده داخلي ومصنوع (A2).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import i18n from '../i18n';
import { AppError, rpc, toAppError } from '../lib/api';
import { supabase, userEmail, USERNAME_RE } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { disablePush, syncPushSubscription } from '../services/push';

export type MyProfile = Profile & { notify_new_offers: boolean; must_change_password: boolean };

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'ready'; session: Session; profile: MyProfile };

type SignUpInput = { fullName: string; username: string; password: string };

type AuthContextValue = {
  state: AuthState;
  signIn: (emailOrUsername: string, password: string) => Promise<'ok' | 'invalid'>;
  signUp: (input: SignUpInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchProfile(userId: string): Promise<MyProfile | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle<MyProfile>();
  return data ?? null;
}

/** null = بيانات غير صحيحة */
async function passwordSession(email: string, password: string): Promise<Session | null> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error && /fetch|network/i.test(error.message)) throw new AppError('NETWORK');
  if (error?.code === 'over_request_rate_limit') throw new AppError('TOO_MANY_ATTEMPTS');
  return data.session;
}

/** اسم مستخدم لحساب بريده حقيقي: الخادم يعرف البريد ويعيد الجلسة فقط (Edge Function ‏username-login) */
async function usernameSession(username: string, password: string): Promise<Session | null> {
  const { data: tokens, error } = await supabase.functions.invoke<{ access_token: string; refresh_token: string }>(
    'username-login', { body: { username, password } },
  );
  if (error) {
    if (error.name === 'FunctionsFetchError') throw new AppError('NETWORK');
    const status = (error as { context?: Response }).context?.status ?? 0;
    if (status === 429) throw new AppError('TOO_MANY_ATTEMPTS');
    if (status >= 500) throw new AppError('UNKNOWN');
  }
  if (error || !tokens) return null;
  const { data, error: sessionError } = await supabase.auth.setSession(tokens);
  if (sessionError) throw toAppError(sessionError);
  return data.session;
}

/** لغة الإشعارات تتبع لغة الواجهة */
async function syncLanguage(profile: MyProfile): Promise<MyProfile> {
  const lang = i18n.language;
  if (profile.language === lang || !['ar', 'en', 'fr'].includes(lang)) return profile;
  try {
    await rpc('update_my_settings', { p_language: lang });
    return { ...profile, language: lang };
  } catch {
    return profile;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const currentUserId = useRef<string | null>(null);

  const resolveSession = useCallback(async (session: Session | null) => {
    if (!session) {
      currentUserId.current = null;
      setState({ status: 'signedOut' });
      return;
    }
    let profile = await fetchProfile(session.user.id);
    if (!profile) {
      // حساب بدون ملف مستخدم (مثلاً حساب لجنة): لا مكان له هنا
      currentUserId.current = null;
      await supabase.auth.signOut();
      setState({ status: 'signedOut' });
      return;
    }
    const firstTime = currentUserId.current !== session.user.id;
    currentUserId.current = session.user.id;
    if (firstTime) {
      profile = await syncLanguage(profile);
      syncPushSubscription();
    }
    const next = profile;
    // لا نعيد رسم التطبيق إذا لم يتغير شيء
    setState((prev) =>
      prev.status === 'ready'
        && prev.session.access_token === session.access_token
        && JSON.stringify(prev.profile) === JSON.stringify(next)
        ? prev
        : { status: 'ready', session, profile: next },
    );
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => resolveSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setTimeout(() => resolveSession(null), 0);
      } else if (event === 'SIGNED_IN' && session && session.user.id !== currentUserId.current) {
        setTimeout(() => resolveSession(session), 0);
      } else if (event === 'TOKEN_REFRESHED' && session) {
        setState((s) => (s.status === 'ready' ? { ...s, session } : s));
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [resolveSession]);

  const signIn = useCallback<AuthContextValue['signIn']>(async (emailOrUsername, password) => {
    const id = emailOrUsername.trim().toLowerCase();
    let session: Session | null;
    if (id.includes('@') && !id.endsWith('hawwili.app')) {
      session = await passwordSession(id, password);
    } else {
      session = await passwordSession(userEmail(id), password);
      if (!session && USERNAME_RE.test(id)) session = await usernameSession(id, password);
    }
    if (!session) return 'invalid';
    const profile = await fetchProfile(session.user.id);
    if (!profile) {
      await supabase.auth.signOut();
      return 'invalid';
    }
    await resolveSession(session);
    return 'ok';
  }, [resolveSession]);

  const signUp = useCallback(async ({ fullName, username, password }: SignUpInput) => {
    const { data, error } = await supabase.auth.signUp({
      email: userEmail(username),
      password,
      options: { data: { full_name: fullName.trim().replace(/\s+/g, ' '), language: i18n.language } },
    });
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === 'user_already_exists' || /already registered/i.test(error.message)) throw new AppError('USER_EXISTS');
      if (code === 'weak_password') throw new AppError('WEAK_PASSWORD');
      throw toAppError(error);
    }
    if (!data.session) throw new AppError('UNKNOWN'); // تأكيد البريد يجب أن يكون متوقفاً (A2)
    await resolveSession(data.session);
  }, [resolveSession]);

  const signOut = useCallback(async () => {
    await disablePush();
    currentUserId.current = null;
    await supabase.auth.signOut();
    setState({ status: 'signedOut' });
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await resolveSession(data.session);
  }, [resolveSession]);

  return <AuthContext.Provider value={{ state, signIn, signUp, signOut, refreshProfile }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

/** للصفحات بعد الدخول فقط */
export function useMe(): MyProfile {
  const { state } = useAuth();
  if (state.status !== 'ready') throw new Error('useMe before sign-in');
  return state.profile;
}
