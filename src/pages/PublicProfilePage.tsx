// الملف العام لمستخدم آخر (02 §7): بدون رقم واتساب
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Avatar, TopBar } from '../components/common';
import { OFFER_SELECT, OfferCard, StartTradeSheet, type OfferWithOwner } from '../components/offers';
import { Card, Empty, ErrorBox, InfoRow, Loading, Stars, VerifiedMark } from '../components/ui';
import { useDebouncedRealtime } from '../hooks/AppData';
import { useAsync } from '../hooks/useAsync';
import { must } from '../lib/api';
import { fmtDate, fmtNumber } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';

export function PublicProfilePage() {
  const { userId = '' } = useParams();
  const { t, i18n } = useTranslation();
  const [selected, setSelected] = useState<OfferWithOwner | null>(null);

  const { data, error, loading, reload } = useAsync(async () => {
    const [p, o] = await Promise.all([
      supabase.from('profiles').select('id, username, full_name, status, rating_avg, rating_count, completed_trades, created_at').eq('id', userId).maybeSingle(),
      supabase.from('offers').select(OFFER_SELECT).eq('owner_id', userId).eq('status', 'open').order('created_at', { ascending: false }),
    ]);
    return { profile: must(p) as Profile | null, offers: must(o) as unknown as OfferWithOwner[] };
  }, [userId]);

  useDebouncedRealtime(['offers'], reload);

  return (
    <>
      <TopBar back title={data?.profile?.full_name ?? ''} />
      <div className="space-y-4 p-4">
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Loading /> : !data?.profile ? <Empty>{t('common.notFound')}</Empty> : (
          <>
            <Card>
              <div className="mb-3 flex items-center gap-3">
                <Avatar name={data.profile.full_name} size="lg" />
                <div>
                  <div className="flex items-center gap-1.5 text-lg font-bold">{data.profile.full_name} <VerifiedMark status={data.profile.status} /></div>
                  <div className="ltr-nums text-sm text-slate-500">@{data.profile.username}</div>
                </div>
              </div>
              <dl>
                <InfoRow label={t('profile.rating')}><Stars avg={data.profile.rating_avg} count={data.profile.rating_count} /></InfoRow>
                <InfoRow label={t('profile.trades')}><span className="ltr-nums">{fmtNumber(data.profile.completed_trades, 0)}</span></InfoRow>
                <InfoRow label={t('profile.memberSince')}><span className="ltr-nums">{fmtDate(data.profile.created_at, i18n.language)}</span></InfoRow>
              </dl>
            </Card>
            <h2 className="px-1 font-semibold text-slate-800">{t('profile.openOffers')}</h2>
            {data.offers.length === 0 ? <Empty>{t('profile.noOpenOffers')}</Empty> : (
              <div className="space-y-3">{data.offers.map((o) => <OfferCard key={o.id} offer={o} onOpen={setSelected} />)}</div>
            )}
          </>
        )}
      </div>
      <StartTradeSheet offer={selected} onClose={() => setSelected(null)} onTaken={reload} />
    </>
  );
}
