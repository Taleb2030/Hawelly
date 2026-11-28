// القسم 1: الرئيسية (02 §4)
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { OFFER_SELECT, OfferCard, StartTradeSheet, type OfferWithOwner } from '../components/offers';
import { PullToRefresh } from '../components/common';
import { Empty, ErrorBox, Loading, Segmented, Tabs } from '../components/ui';
import { useDebouncedRealtime } from '../hooks/AppData';
import { useAsync } from '../hooks/useAsync';
import { must } from '../lib/api';
import { supabase } from '../lib/supabase';
import type { Currency } from '../lib/types';

type Sort = 'best' | 'newest';

export function HomePage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab: Currency = params.get('tab') === 'UM' ? 'UM' : 'RUB';
  const sort: Sort = params.get('sort') === 'newest' ? 'newest' : 'best';
  const focusOffer = params.get('offer');
  const [selected, setSelected] = useState<OfferWithOwner | null>(null);

  const { data, error, loading, reload } = useAsync(async () => {
    return must(await supabase.from('offers').select(OFFER_SELECT).in('status', ['open', 'locked']).limit(500)) as unknown as OfferWithOwner[];
  }, []);

  // تحديث مباشر: عرض جديد، قُفل، عاد مفتوحاً
  useDebouncedRealtime(['offers'], reload);

  // رابط إشعار "عرض جديد": /?offer=id → نفتح التبويب الصحيح وننزل إليه
  useEffect(() => {
    if (!focusOffer || !data) return;
    const o = data.find((x) => x.id === focusOffer);
    if (!o) return;
    if (o.have_currency !== tab) {
      setParams((p) => { p.set('tab', o.have_currency); return p; }, { replace: true });
      return;
    }
    requestAnimationFrame(() => document.getElementById(`offer-${o.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }, [focusOffer, data, tab, setParams]);

  const offers = useMemo(() => {
    const list = (data ?? []).filter((o) => o.have_currency === tab);
    // الأفضل سعراً: لمن يريد الروبل الأقل أولاً، ولمن يريد الأوقية الأعلى أولاً. المقفلة في الآخر.
    const byPrice = (a: OfferWithOwner, b: OfferWithOwner) => (tab === 'RUB' ? a.rate - b.rate : b.rate - a.rate);
    const byNewest = (a: OfferWithOwner, b: OfferWithOwner) => b.created_at.localeCompare(a.created_at);
    return list.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return sort === 'best' ? byPrice(a, b) || byNewest(a, b) : byNewest(a, b);
    });
  }, [data, tab, sort]);

  const set = (key: string, value: string) => setParams((p) => { p.set(key, value); p.delete('offer'); return p; }, { replace: true });

  return (
    <PullToRefresh onRefresh={reload}>
      <header className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-2">
          <img src="/icons/icon-192.png" alt="" className="size-8 rounded-lg" />
          <span className="text-xl font-bold text-slate-900">{t('app.name')}</span>
        </div>
        <LanguageSwitcher />
      </header>
      <div className="space-y-3 px-4">
        <Tabs
          tabs={[{ key: 'RUB' as Currency, label: t('home.tabRub') }, { key: 'UM' as Currency, label: t('home.tabUm') }]}
          value={tab}
          onChange={(k) => set('tab', k)}
        />
        <Segmented<Sort>
          value={sort}
          onChange={(k) => set('sort', k)}
          options={[{ key: 'best', label: t('home.sortBest') }, { key: 'newest', label: t('home.sortNewest') }]}
          className="text-xs"
        />
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Loading /> : offers.length === 0 ? <Empty>{t('home.empty')}</Empty> : (
          <div className="space-y-3 pb-4">
            {offers.map((o) => <OfferCard key={o.id} offer={o} onOpen={setSelected} highlight={o.id === focusOffer} />)}
          </div>
        )}
      </div>
      <StartTradeSheet offer={selected} onClose={() => setSelected(null)} onTaken={reload} />
    </PullToRefresh>
  );
}
