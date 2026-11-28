// القسم 2: البيع والشراء (02 §5): عروضي + صفقاتي
import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMe } from '../auth/AuthProvider';
import { Countdown, TopBar } from '../components/common';
import { Amount, Badge, Button, Card, Empty, ErrorBox, Loading, Modal, Notice, OfferStatusBadge, Tabs, TradeStatusBadge } from '../components/ui';
import { useDebouncedRealtime } from '../hooks/AppData';
import { useAction, useAsync } from '../hooks/useAsync';
import { must, rpc } from '../lib/api';
import { canTrade } from '../lib/canTrade';
import { fmtDateTime, fmtNumber, otherCurrency } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { Currency, Offer, Trade } from '../lib/types';

type Tab = 'offers' | 'trades';
type MyOffer = Offer & { note: string | null; created_at: string };
type TradeRow = Trade & { offer: { have_currency: Currency } | null };

export function TradePage() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'trades' ? 'trades' : 'offers';
  const flash = (location.state as { flash?: string } | null)?.flash;

  return (
    <>
      <TopBar
        title={t('trade.title')}
        actions={canTrade(me) && <Button variant="primary" size="sm" onClick={() => navigate('/trade/new')}>{t('trade.newOffer')}</Button>}
      />
      <div className="space-y-3 p-4">
        {flash && <Notice tone="success">{flash}</Notice>}
        <Tabs
          tabs={[{ key: 'offers' as Tab, label: t('trade.tabOffers') }, { key: 'trades' as Tab, label: t('trade.tabTrades') }]}
          value={tab}
          onChange={(k) => setParams({ tab: k }, { replace: true })}
        />
        {tab === 'offers' ? <MyOffers /> : <MyTrades />}
      </div>
    </>
  );
}

function MyOffers() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const [cancelling, setCancelling] = useState<MyOffer | null>(null);
  const cancel = useAction();

  const { data, error, loading, reload } = useAsync(async () => {
    return must(await supabase.from('offers').select('*').eq('owner_id', me.id).order('created_at', { ascending: false })) as MyOffer[];
  }, [me.id]);
  useDebouncedRealtime(['offers', 'trades'], reload);

  const doCancel = async () => {
    if (!cancelling) return;
    const r = await cancel.run(() => rpc('cancel_offer', { p_offer_id: cancelling.id }));
    if (r !== undefined) { setCancelling(null); reload(); }
  };

  if (loading && !data) return <Loading />;
  return (
    <>
      <ErrorBox error={error} onRetry={reload} />
      {data?.length === 0 ? <Empty>{t('trade.offersEmpty')}</Empty> : (
        <div className="space-y-3">
          {data?.map((o) => (
            <Card key={o.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <Amount value={o.remaining_amount} currency={o.have_currency} className="text-lg" />
                  <p className="ltr-nums text-xs text-slate-500">
                    {t('trade.remaining', { remaining: fmtNumber(o.remaining_amount), total: fmtNumber(o.total_amount) })}
                  </p>
                </div>
                <OfferStatusBadge status={o.status} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <span className="ltr-nums font-medium text-brand-800">{t('home.rate', { rate: fmtNumber(o.rate, 4) })}</span>
                <Badge tone={o.allow_partial ? 'teal' : 'slate'}>{o.allow_partial ? t('home.partial') : t('home.onePayment')}</Badge>
                <span className="ltr-nums text-xs text-slate-400">{fmtDateTime(o.created_at, i18n.language)}</span>
              </div>
              {o.note && <p className="mt-2 text-sm text-slate-600">{o.note}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {o.status === 'open' && (
                  <>
                    <Button size="sm" onClick={() => navigate(`/trade/edit/${o.id}`)}>{t('trade.edit')}</Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setCancelling(o)}>{t('trade.cancelOffer')}</Button>
                  </>
                )}
                {o.status === 'locked' && o.locked_by_trade && (
                  <Button size="sm" variant="primary" onClick={() => navigate(`/chat/${o.locked_by_trade}`)}>{t('trade.openChat')}</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        title={t('trade.cancelOffer')}
        footer={<><Button onClick={() => setCancelling(null)}>{t('common.back')}</Button><Button variant="danger" loading={cancel.busy} onClick={doCancel}>{t('trade.cancelOffer')}</Button></>}
      >
        <p className="text-sm text-slate-700">{t('trade.cancelOfferConfirm')}</p>
        <ErrorBox error={cancel.error} />
      </Modal>
    </>
  );
}

function MyTrades() {
  const { t, i18n } = useTranslation();
  const me = useMe();

  const { data, error, loading, reload } = useAsync(async () => {
    const trades = must(await supabase.from('trades')
      .select('*, offer:offers!trades_offer_id_fkey(have_currency)')
      .or(`owner_id.eq.${me.id},taker_id.eq.${me.id}`)
      .order('started_at', { ascending: false })
      .limit(200)) as unknown as TradeRow[];
    const ids = [...new Set(trades.map((tr) => (tr.owner_id === me.id ? tr.taker_id : tr.owner_id)))];
    const { data: profiles } = ids.length ? await supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
    const names = Object.fromEntries((profiles ?? []).map((p) => [p.id, p.full_name as string]));
    return { trades, names };
  }, [me.id]);
  useDebouncedRealtime(['trades'], reload);

  if (loading && !data) return <Loading />;
  const active = data?.trades.filter((tr) => tr.status === 'active') ?? [];
  const past = data?.trades.filter((tr) => tr.status !== 'active') ?? [];

  const row = (tr: TradeRow) => {
    const isOwner = tr.owner_id === me.id;
    const have = tr.offer?.have_currency ?? 'RUB';
    const other = data?.names[isOwner ? tr.taker_id : tr.owner_id] ?? '';
    const myConfirmed = isOwner ? tr.owner_confirmed_at : tr.taker_confirmed_at;
    const otherConfirmed = isOwner ? tr.taker_confirmed_at : tr.owner_confirmed_at;
    return (
      <Link key={tr.id} to={`/chat/${tr.id}`} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-600">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="truncate font-semibold">{t('trade.with', { name: other })}</span>
          {tr.status === 'active' ? <span className="flex items-center gap-1 text-sm">⏱ <Countdown until={tr.expires_at} onExpire={() => window.setTimeout(reload, 5000)} /></span> : <TradeStatusBadge status={tr.status} />}
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div><div className="text-xs text-slate-500">{t('trade.youGive')}</div><Amount value={isOwner ? tr.amount : tr.counter_amount} currency={isOwner ? have : otherCurrency(have)} /></div>
          <div><div className="text-xs text-slate-500">{t('trade.youGet')}</div><Amount value={isOwner ? tr.counter_amount : tr.amount} currency={isOwner ? otherCurrency(have) : have} /></div>
        </div>
        {tr.status === 'active' ? (
          <div className="mt-2 flex flex-wrap gap-x-3 text-xs">
            <span className={myConfirmed ? 'text-emerald-700' : 'text-slate-500'}>{myConfirmed ? t('tradeCard.youConfirmed') : t('tradeCard.youNotConfirmed')}</span>
            <span className={otherConfirmed ? 'text-emerald-700' : 'text-slate-500'}>{otherConfirmed ? t('tradeCard.otherConfirmed', { name: other }) : t('tradeCard.waitingFor', { name: other })}</span>
          </div>
        ) : (
          <p className="ltr-nums mt-2 text-xs text-slate-400">{fmtDateTime(tr.closed_at ?? tr.started_at, i18n.language)}</p>
        )}
      </Link>
    );
  };

  return (
    <>
      <ErrorBox error={error} onRetry={reload} />
      {data && data.trades.length === 0 && <Empty>{t('trade.tradesEmpty')}</Empty>}
      {active.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-semibold text-slate-600">{t('trade.active')}</h2>
          {active.map(row)}
        </section>
      )}
      {past.length > 0 && (
        <section className="space-y-2 pt-2">
          <h2 className="px-1 text-sm font-semibold text-slate-600">{t('trade.past')}</h2>
          {past.map(row)}
        </section>
      )}
    </>
  );
}
