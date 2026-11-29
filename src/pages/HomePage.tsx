// القسم 1: الرئيسية (02 §4)
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { OFFER_SELECT, OfferCard, StartTradeSheet, type OfferWithOwner } from '../components/offers';
import { AnimatedList, PullToRefresh } from '../components/common';
import { SparkIcon } from '../components/icons';
import { Empty, ErrorBox, Loading, Segmented, cx } from '../components/ui';
import { useDebouncedRealtime } from '../hooks/AppData';
import { useAsync } from '../hooks/useAsync';
import { must } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { useCountUp, useFadeUp } from '../lib/motion';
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
  const hero = useRef<HTMLElement>(null);
  useFadeUp(hero);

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

  const stats = useMemo(() => {
    const open = (data ?? []).filter((o) => o.status === 'open');
    const rub = open.filter((o) => o.have_currency === 'RUB').map((o) => Number(o.rate));
    const um = open.filter((o) => o.have_currency === 'UM').map((o) => Number(o.rate));
    return {
      bestRub: rub.length ? Math.min(...rub) : null, // لمن يريد الروبل: الأقل أوقية مقابل الروبل
      bestUm: um.length ? Math.max(...um) : null, // لمن يريد الأوقية: الأكثر أوقية مقابل الروبل
      openRub: rub.length,
      openUm: um.length,
    };
  }, [data]);

  const set = (key: string, value: string) => setParams((p) => { p.set(key, value); p.delete('offer'); return p; }, { replace: true });

  return (
    <PullToRefresh onRefresh={reload}>
      <header className="flex items-center justify-between px-4 pt-4 pb-3">
        <div className="flex items-center gap-2.5">
          <img src="/icons/icon-192.png" alt="" className="size-9 rounded-xl shadow-sm" />
          <span className="text-2xl font-bold tracking-tight text-foreground">{t('app.name')}</span>
        </div>
        <LanguageSwitcher />
      </header>
      <div className="space-y-4 px-4">
        {/* البطاقة الرئيسية: أفضل سعر الآن في الاتجاهين، والضغط يغيّر القائمة */}
        <section ref={hero} className="hero-gradient relative overflow-hidden rounded-[1.75rem] p-4 shadow-card ring-1 ring-hero-ring">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-hero-fg-2">
            <SparkIcon className="size-4" />
            {t('home.bestNow')}
          </div>
          <div className="grid grid-cols-2 gap-2.5" role="tablist">
            <RateTile active={tab === 'RUB'} onClick={() => set('tab', 'RUB')} title={t('home.tabRub')} subtitle={t('home.forRub')} rate={stats.bestRub} count={stats.openRub} />
            <RateTile active={tab === 'UM'} onClick={() => set('tab', 'UM')} title={t('home.tabUm')} subtitle={t('home.forUm')} rate={stats.bestUm} count={stats.openUm} />
          </div>
        </section>

        <Segmented<Sort>
          value={sort}
          onChange={(k) => set('sort', k)}
          options={[{ key: 'best', label: t('home.sortBest') }, { key: 'newest', label: t('home.sortNewest') }]}
          className="text-xs"
        />
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Loading /> : offers.length === 0 ? <Empty>{t('home.empty')}</Empty> : (
          <AnimatedList key={`${tab}-${sort}`} className="space-y-3 pb-4">
            {offers.map((o) => <OfferCard key={o.id} offer={o} onOpen={setSelected} highlight={o.id === focusOffer} />)}
          </AnimatedList>
        )}
      </div>
      <StartTradeSheet offer={selected} onClose={() => setSelected(null)} onTaken={reload} />
    </PullToRefresh>
  );
}

/** مربع "أفضل سعر" داخل البطاقة الرئيسية، مع عدّ تصاعدي للرقم */
function RateTile({ active, onClick, title, subtitle, rate, count }: { active: boolean; onClick: () => void; title: string; subtitle: string; rate: number | null; count: number }) {
  const { t } = useTranslation();
  const shown = useCountUp(rate);
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cx(
        'flex flex-col items-start gap-1 rounded-2xl p-3 text-start transition duration-200 active:scale-[0.98]',
        active ? 'bg-hero-tile-active shadow-sm ring-2 ring-hero-ring-active' : 'bg-hero-tile ring-1 ring-hero-ring hover:bg-hero-tile-active',
      )}
    >
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-[11px] text-hero-fg-2">{subtitle}</span>
      <span className="ltr-nums mt-1 text-2xl font-bold tracking-tight">{shown == null ? '—' : fmtNumber(shown, 2)}</span>
      <span className="text-[11px] text-hero-fg-2">{rate == null ? t('home.noOpen') : <>{t('currency.UM')} / 1 {t('currency.RUB')} · {t('home.openCount', { count })}</>}</span>
    </button>
  );
}
