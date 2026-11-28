// القسم 4: ملفي + الإعدادات (02 §7)
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth, useMe } from '../auth/AuthProvider';
import { Avatar, TopBar } from '../components/common';
import { BellIcon } from '../components/icons';
import { Button, Card, ErrorBox, InfoRow, Modal, Notice, Segmented, Stars, Toggle, UserStatusBadge, VerifiedMark } from '../components/ui';
import { useAction } from '../hooks/useAsync';
import { LANGS, type Lang } from '../i18n';
import { rpc } from '../lib/api';
import { fmtDate, fmtNumber } from '../lib/format';
import { supabase } from '../lib/supabase';
import { enablePush, pushState, type PushState } from '../services/push';
import { ChangePasswordForm } from './AuthPages';

export function ProfilePage() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const { signOut, refreshProfile } = useAuth();
  const [push, setPush] = useState<PushState | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordDone, setPasswordDone] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const settings = useAction();
  const notif = useAction();

  useEffect(() => { pushState().then(setPush); }, []);

  useEffect(() => {
    if (me.status !== 'rejected') return;
    supabase.from('my_verification_status').select('reject_reason').order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => setReason((data?.[0]?.reject_reason as string | undefined) ?? null));
  }, [me.status]);

  // اللغة: الواجهة فوراً (يتغير الاتجاه بدون إعادة تحميل) + لغة الإشعارات في الحساب
  const changeLanguage = async (lang: Lang) => {
    await i18n.changeLanguage(lang);
    await settings.run(async () => { await rpc('update_my_settings', { p_language: lang }); await refreshProfile(); return true; });
  };

  const toggleNewOffers = (v: boolean) =>
    settings.run(async () => { await rpc('update_my_settings', { p_notify_new_offers: v }); await refreshProfile(); return true; });

  // بضغطة زر فقط (شرط iPhone)، وبدون أي شاشة شرح (قرار 4.6)
  const turnOnPush = async () => {
    const r = await notif.run(enablePush);
    if (r) setPush(r);
  };

  return (
    <>
      <TopBar title={t('profile.title')} />
      <div className="space-y-4 p-4">
        <Card>
          <div className="mb-3 flex items-center gap-3">
            <Avatar name={me.full_name} size="lg" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-lg font-bold"><span className="truncate">{me.full_name}</span> <VerifiedMark status={me.status} /></div>
              <div className="ltr-nums text-sm text-muted">@{me.username}</div>
            </div>
          </div>
          <dl>
            <InfoRow label={t('profile.rating')}><Stars avg={me.rating_avg} count={me.rating_count} /></InfoRow>
            <InfoRow label={t('profile.trades')}><span className="ltr-nums">{fmtNumber(me.completed_trades, 0)}</span></InfoRow>
            <InfoRow label={t('profile.memberSince')}><span className="ltr-nums">{fmtDate(me.created_at, i18n.language)}</span></InfoRow>
          </dl>
        </Card>

        <Card title={t('profile.verification')} actions={<UserStatusBadge status={me.status} />}>
          {me.status === 'pending' && <p className="text-sm text-foreground-2">{t('statusBar.pending')}</p>}
          {me.status === 'rejected' && reason && <Notice tone="danger">{t('statusBar.rejected', { reason })}</Notice>}
          {(me.status === 'unverified' || me.status === 'rejected') && (
            <Link to="/profile/verify" className="mt-3 flex w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white">
              {me.status === 'unverified' ? t('profile.verify') : t('statusBar.newRequest')}
            </Link>
          )}
          {me.status === 'verified' && <p className="text-sm text-foreground-2">✔ {t('userStatus.verified')}</p>}
        </Card>

        <Card title={t('profile.settings')}>
          <div className="space-y-4">
            <div className="space-y-2">
              <span className="text-sm font-medium text-foreground-2">{t('profile.language')}</span>
              <Segmented<Lang> value={(LANGS as readonly string[]).includes(i18n.language) ? (i18n.language as Lang) : 'ar'} onChange={changeLanguage} options={LANGS.map((l) => ({ key: l, label: t(`lang.${l}`) }))} />
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <span className="text-sm font-medium text-foreground-2">{t('profile.notifications')}</span>
              {push === 'granted' ? <p className="text-sm text-success">{t('profile.notificationsOn')}</p>
                : push === 'denied' ? <p className="text-sm text-muted">{t('profile.notificationsDenied')}</p>
                : push === 'unsupported' ? <p className="text-sm text-muted">{t('profile.notificationsUnsupported')}</p>
                : <Button variant="primary" className="w-full" loading={notif.busy} onClick={turnOnPush}><BellIcon className="size-5" />{t('profile.enableNotifications')}</Button>}
              <ErrorBox error={notif.error} />
              <Toggle checked={me.notify_new_offers} onChange={toggleNewOffers} disabled={settings.busy} label={t('profile.newOffers')} />
            </div>

            <div className="border-t border-border pt-3">
              {passwordDone && <div className="mb-2"><Notice tone="success">{t('changePassword.done')}</Notice></div>}
              <Button className="w-full" onClick={() => { setPasswordDone(false); setPasswordOpen(true); }}>{t('profile.changePassword')}</Button>
            </div>
            <ErrorBox error={settings.error} />
          </div>
        </Card>

        <Button variant="ghost" className="w-full !text-danger" onClick={signOut}>{t('profile.signOut')}</Button>
      </div>

      <Modal open={passwordOpen} onClose={() => setPasswordOpen(false)} title={t('profile.changePassword')}>
        <ChangePasswordForm onDone={() => { setPasswordOpen(false); setPasswordDone(true); }} />
      </Modal>
    </>
  );
}
