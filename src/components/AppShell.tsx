// الهيكل: شريط الحالة (أعلى) + المحتوى + شريط التنقل السفلي بأربع أيقونات (02 §3)
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useMatch } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMe } from '../auth/AuthProvider';
import { useAppData } from '../hooks/AppData';
import { supabase } from '../lib/supabase';
import { ChatIcon, HomeIcon, SwapIcon, UserIcon } from './icons';
import { CountBadge, cx } from './ui';

/** شريط الحالة حسب profiles.status (المحظور له شاشة كاملة في App.tsx) */
export function StatusBar() {
  const { t } = useTranslation();
  const me = useMe();
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    if (me.status !== 'rejected') return;
    supabase.from('my_verification_status').select('reject_reason').order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => setReason((data?.[0]?.reject_reason as string | undefined) ?? null));
  }, [me.status]);

  if (me.status === 'verified' || me.status === 'banned') return null;
  const tone = me.status === 'pending' ? 'bg-warning-soft text-warning border-warning/30' : me.status === 'rejected' ? 'bg-danger-soft text-danger border-danger/30' : 'bg-primary-soft text-link border-primary-soft';
  return (
    <div className={cx('flex items-center justify-between gap-3 border-b px-4 py-2.5 text-sm', tone)}>
      <span>
        {me.status === 'unverified' && t('statusBar.unverified')}
        {me.status === 'pending' && t('statusBar.pending')}
        {me.status === 'rejected' && t('statusBar.rejected', { reason: reason ?? '' })}
      </span>
      {(me.status === 'unverified' || me.status === 'rejected') && (
        <Link to="/profile/verify" className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white">
          {me.status === 'unverified' ? t('statusBar.verifyNow') : t('statusBar.newRequest')}
        </Link>
      )}
    </div>
  );
}

export function OfflineBar() {
  const { t } = useTranslation();
  const { online } = useAppData();
  if (online) return null;
  return <div className="bg-slate-800 px-4 py-1.5 text-center text-xs font-medium text-white">{t('common.offline')}</div>;
}

function BottomNav() {
  const { t } = useTranslation();
  const me = useMe();
  const { activeTrades, unread } = useAppData();
  const items = [
    { to: '/', label: t('nav.home'), Icon: HomeIcon, end: true },
    { to: '/trade', label: t('nav.trade'), Icon: SwapIcon, count: activeTrades },
    { to: '/chat', label: t('nav.chat'), Icon: ChatIcon, count: unread },
    { to: '/profile', label: t('nav.profile'), Icon: UserIcon, dot: me.status === 'unverified' || me.status === 'rejected' },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-surface/90 shadow-[0_-4px_20px_-8px_rgb(0_0_0/0.12)] backdrop-blur-xl" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="mx-auto grid max-w-lg grid-cols-4">
        {items.map(({ to, label, Icon, count, dot, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => cx('group relative flex min-h-14 flex-col items-center justify-center gap-1 pt-1.5 pb-1 text-[11px] font-semibold transition-colors', isActive ? 'text-link' : 'text-muted hover:text-foreground-2')}
          >
            {({ isActive }) => (
              <>
                <span className={cx('relative flex h-8 w-14 items-center justify-center rounded-full transition-all duration-300', isActive ? 'bg-primary-soft' : 'group-active:bg-surface-2')}>
                  <Icon className={cx('size-6 transition-transform duration-300', isActive && 'scale-105')} strokeWidth={isActive ? 2.4 : 2} />
                  {!!count && <span className="absolute -top-1 end-1"><CountBadge n={count} /></span>}
                  {dot && <span className="absolute top-0.5 end-3 size-2.5 rounded-full bg-red-600 ring-2 ring-surface" />}
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

export function AppShell() {
  // شاشة المحادثة بملء الشاشة مثل واتساب (بدون الشريط السفلي)
  const inChat = useMatch('/chat/:tradeId');
  return (
    <div className="min-h-dvh bg-background" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="sticky top-0 z-20" style={{ top: 'env(safe-area-inset-top)' }}>
        <OfflineBar />
        {!inChat && <StatusBar />}
      </div>
      <main className={cx('mx-auto max-w-lg', !inChat && 'pb-24')}>
        <Outlet />
      </main>
      {!inChat && <BottomNav />}
    </div>
  );
}
