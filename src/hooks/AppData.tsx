// بيانات مشتركة بعد الدخول:
// - اشتراك Realtime واحد (messages، trades، offers، وصف المستخدم في profiles) يوزّع الأحداث على الصفحات.
// - شارات الشريط السفلي: عدد الصفقات النشطة وعدد الرسائل غير المقروءة.
// - حالة الاتصال بالإنترنت.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { useAuth, useMe } from '../auth/AuthProvider';
import i18n from '../i18n';
import { rpc } from '../lib/api';
import { supabase } from '../lib/supabase';
import { askForPushOnFirstTap } from '../services/push';

export type Topic = 'messages' | 'trades' | 'offers' | 'profile';
type Payload = RealtimePostgresChangesPayload<Record<string, unknown>>;
type Listener = (payload: Payload) => void;

type AppDataValue = {
  activeTrades: number;
  unread: number;
  online: boolean;
  refreshCounts: () => void;
  subscribe: (topic: Topic, listener: Listener) => () => void;
};

const AppDataContext = createContext<AppDataValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const me = useMe();
  const { refreshProfile } = useAuth();
  const [activeTrades, setActiveTrades] = useState(0);
  const [unread, setUnread] = useState(0);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const listeners = useRef(new Map<Topic, Set<Listener>>());
  const countsTimer = useRef<number | undefined>(undefined);

  const loadCounts = useCallback(async () => {
    const [trades, convs] = await Promise.all([
      supabase.from('trades').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.rpc('my_conversations'),
    ]);
    if (!trades.error) setActiveTrades(trades.count ?? 0);
    if (!convs.error) setUnread(((convs.data ?? []) as { unread: number }[]).reduce((n, c) => n + (c.unread ?? 0), 0));
  }, []);

  const refreshCounts = useCallback(() => {
    window.clearTimeout(countsTimer.current);
    countsTimer.current = window.setTimeout(loadCounts, 300);
  }, [loadCounts]);

  const emit = useCallback((topic: Topic, payload: Payload) => {
    listeners.current.get(topic)?.forEach((l) => l(payload));
  }, []);

  const subscribe = useCallback((topic: Topic, listener: Listener) => {
    if (!listeners.current.has(topic)) listeners.current.set(topic, new Set());
    listeners.current.get(topic)!.add(listener);
    return () => listeners.current.get(topic)?.delete(listener);
  }, []);

  useEffect(() => {
    loadCounts();
    const channel = supabase
      .channel(`user-${me.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (p) => { emit('messages', p); refreshCounts(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trades' }, (p) => { emit('trades', p); refreshCounts(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'offers' }, (p) => emit('offers', p))
      // حالة حسابي: توثيق أو حظر يظهر فوراً (02 §10)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${me.id}` }, (p) => { emit('profile', p); refreshProfile(); })
      .subscribe();

    const onOnline = () => { setOnline(true); loadCounts(); refreshProfile(); };
    const onOffline = () => setOnline(false);
    const onVisible = () => { if (document.visibilityState === 'visible') { loadCounts(); refreshProfile(); } };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(countsTimer.current);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [me.id, emit, loadCounts, refreshCounts, refreshProfile]);

  // الإشعارات مفعّلة افتراضياً: طلب الإذن مع أول لمسة (مرة واحدة لكل جهاز)
  useEffect(() => askForPushOnFirstTap(), []);

  // تغيير اللغة من أي مكان (زر اللغة أو الإعدادات) يُحفظ في الحساب، فتصل الإشعارات بنفس اللغة
  useEffect(() => {
    const onChange = (lang: string) => {
      if (['ar', 'en', 'fr'].includes(lang)) rpc('update_my_settings', { p_language: lang }).then(refreshProfile).catch(() => undefined);
    };
    i18n.on('languageChanged', onChange);
    return () => { i18n.off('languageChanged', onChange); };
  }, [refreshProfile]);

  return (
    <AppDataContext.Provider value={{ activeTrades, unread, online, refreshCounts, subscribe }}>
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppDataValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData outside AppDataProvider');
  return ctx;
}

/** يستدعي handler عند كل حدث في الموضوع (بدون إعادة الاشتراك عند كل رسم) */
export function useRealtime(topic: Topic, handler: Listener) {
  const { subscribe } = useAppData();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe(topic, (p) => ref.current(p)), [subscribe, topic]);
}

/** إعادة تحميل مؤجلة عند أحداث متتالية */
export function useDebouncedRealtime(topics: Topic[], reload: () => void, delay = 400) {
  const timer = useRef<number | undefined>(undefined);
  const ref = useRef(reload);
  ref.current = reload;
  const { subscribe } = useAppData();
  const key = topics.join(',');
  useEffect(() => {
    const fire = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => ref.current(), delay);
    };
    const offs = key.split(',').map((t) => subscribe(t as Topic, fire));
    return () => {
      window.clearTimeout(timer.current);
      offs.forEach((off) => off());
    };
  }, [key, subscribe, delay]);
}
