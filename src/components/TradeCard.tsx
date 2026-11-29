// بطاقة الصفقة الثابتة تحت رأس المحادثة (02 §6.2)
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAction } from '../hooks/useAsync';
import { rpc } from '../lib/api';
import { fmtNumber, otherCurrency, toNewUm } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { Currency, Trade } from '../lib/types';
import { Countdown } from './common';
import { AlertIcon, ClockIcon } from './icons';
import { Amount, Button, ErrorBox, Modal, Notice, StarInput, TextArea, TradeStatusBadge, cx } from './ui';

type Props = {
  trade: Trade;
  have: Currency;
  meId: string;
  otherName: string;
  onChanged: () => void;
};

type Dialog = 'confirm' | 'reject' | 'cancel' | 'report' | null;

export function TradeCard({ trade, have, meId, otherName, onChanged }: Props) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [expired, setExpired] = useState(() => new Date(trade.expires_at).getTime() <= Date.now());
  const [reportText, setReportText] = useState('');
  const [reported, setReported] = useState(false);
  const [myRating, setMyRating] = useState<number | null>(null);
  const [stars, setStars] = useState(0);
  const action = useAction();
  const rate = useAction();

  const isOwner = trade.owner_id === meId;
  const other = otherCurrency(have);
  const active = trade.status === 'active' && !expired;
  const myConfirmed = isOwner ? trade.owner_confirmed_at : trade.taker_confirmed_at;
  const otherConfirmed = isOwner ? trade.taker_confirmed_at : trade.owner_confirmed_at;

  useEffect(() => setExpired(new Date(trade.expires_at).getTime() <= Date.now()), [trade.expires_at]);

  // التقييم مرة واحدة بعد الاكتمال (A5)
  useEffect(() => {
    if (trade.status !== 'completed') return;
    supabase.from('ratings').select('stars').eq('trade_id', trade.id).eq('rater_id', meId).maybeSingle()
      .then(({ data }) => setMyRating((data?.stars as number | undefined) ?? 0));
  }, [trade.id, trade.status, meId]);

  const runAction = async (fn: string, args: Record<string, unknown>) => {
    const r = await action.run(() => rpc(fn, args));
    if (r !== undefined) {
      setDialog(null);
      onChanged();
    }
  };

  const submitRating = async (n: number) => {
    setStars(n);
    const r = await rate.run(() => rpc('rate_trade', { p_trade_id: trade.id, p_stars: n }));
    if (r !== undefined) setMyRating(n);
  };

  // بالأوقية القديمة، مع الأوقية الجديدة بين قوسين (A1)
  const umAmount = have === 'UM' ? trade.amount : trade.counter_amount;
  const rubAmount = have === 'RUB' ? trade.amount : trade.counter_amount;

  return (
    <div className="px-2.5 pt-2">
    <section className="rounded-2xl bg-surface/95 px-3.5 py-3 shadow-card ring-1 ring-border/70 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-foreground">
          <span className="ltr-nums">{fmtNumber(rubAmount)}</span> {t('currency.RUB')} ⇄ <span className="ltr-nums">{fmtNumber(umAmount)}</span> {t('currency.UM')}
          <span className="font-normal text-muted"> (<span className="ltr-nums">{fmtNumber(toNewUm(umAmount))}</span> {t('currency.newUm')}) · <span>{t('tradeCard.rate', { rate: fmtNumber(trade.rate, 4) })}</span></span>
        </p>
        {trade.status === 'active' && !expired ? (
          <span className="flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-sm"><ClockIcon className="size-4 text-muted" /><Countdown until={trade.expires_at} onExpire={() => { setExpired(true); window.setTimeout(onChanged, 4000); }} /></span>
        ) : (
          trade.status === 'active' ? <span className="text-sm font-medium text-warning">{t('system.trade_expired')}</span> : <TradeStatusBadge status={trade.status} />
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-surface-2 px-2.5 py-1.5"><span className="text-muted">{t('tradeCard.youSend')}: </span><Amount value={isOwner ? trade.amount : trade.counter_amount} currency={isOwner ? have : other} className="inline-flex text-xs" /></div>
        <div className="rounded-xl bg-primary-soft px-2.5 py-1.5"><span className="text-muted">{t('tradeCard.youReceive')}: </span><Amount value={isOwner ? trade.counter_amount : trade.amount} currency={isOwner ? other : have} className="inline-flex text-xs" /></div>
      </div>

      {trade.status === 'active' && (
        <p className="mt-1.5 text-xs">
          <span className={myConfirmed ? 'text-success' : 'text-muted'}>{myConfirmed ? t('tradeCard.youConfirmed') : t('tradeCard.youNotConfirmed')}</span>
          <span className="text-border"> · </span>
          <span className={otherConfirmed ? 'text-success' : 'text-muted'}>{otherConfirmed ? t('tradeCard.otherConfirmed', { name: otherName }) : t('tradeCard.waitingFor', { name: otherName })}</span>
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {active && !myConfirmed && <Button size="sm" variant="success" onClick={() => setDialog('confirm')}>✔ {t('tradeCard.confirm')}</Button>}
        {active && (isOwner
          ? <Button size="sm" variant="ghost" className="!text-danger" onClick={() => setDialog('reject')}>{t('tradeCard.reject')}</Button>
          : <Button size="sm" variant="ghost" className="!text-danger" onClick={() => setDialog('cancel')}>{t('tradeCard.cancel')}</Button>)}
        <Button size="sm" variant="ghost" className="ms-auto !text-warning" onClick={() => { setReportText(''); setDialog('report'); }}><AlertIcon className="size-4" />{t('tradeCard.report')}</Button>
      </div>

      {trade.status === 'completed' && myRating === 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-soft px-3 py-2">
          <span className="text-sm font-medium text-warning">{t('tradeCard.rateTitle', { name: otherName })}</span>
          <StarInput value={stars} onChange={submitRating} disabled={rate.busy} />
          <ErrorBox error={rate.error} />
        </div>
      )}
      {trade.status === 'completed' && !!myRating && <p className="mt-1 text-xs text-muted">{t('tradeCard.rated')} · <span className="text-amber-500">{'★'.repeat(myRating)}</span></p>}
      {reported && <div className="mt-2"><Notice tone="success">{t('tradeCard.reported')}</Notice></div>}

      {/* نوافذ التأكيد */}
      <Modal
        open={dialog === 'confirm' || dialog === 'reject' || dialog === 'cancel'}
        onClose={() => setDialog(null)}
        title={dialog === 'confirm' ? t('tradeCard.confirmTitle') : dialog === 'reject' ? t('tradeCard.reject') : t('tradeCard.cancel')}
        footer={
          <>
            <Button onClick={() => setDialog(null)}>{t('common.back')}</Button>
            <Button
              variant={dialog === 'confirm' ? 'success' : 'danger'}
              loading={action.busy}
              onClick={() => runAction(dialog === 'confirm' ? 'confirm_trade' : dialog === 'reject' ? 'reject_trade' : 'cancel_trade', { p_trade_id: trade.id })}
            >
              {dialog === 'confirm' ? t('tradeCard.confirm') : dialog === 'reject' ? t('tradeCard.reject') : t('tradeCard.cancel')}
            </Button>
          </>
        }
      >
        <p className={cx('text-sm', dialog === 'confirm' ? 'font-medium text-foreground' : 'text-foreground-2')}>
          {dialog === 'confirm' ? t('tradeCard.confirmText') : dialog === 'reject' ? t('tradeCard.rejectText') : t('tradeCard.cancelText')}
        </p>
        <ErrorBox error={action.error} />
      </Modal>

      <Modal
        open={dialog === 'report'}
        onClose={() => setDialog(null)}
        title={t('tradeCard.reportTitle')}
        footer={
          <>
            <Button onClick={() => setDialog(null)}>{t('common.cancel')}</Button>
            <Button
              variant="danger"
              loading={action.busy}
              disabled={!reportText.trim()}
              onClick={async () => {
                const r = await action.run(() => rpc('report_trade', { p_trade_id: trade.id, p_description: reportText.trim() }));
                if (r !== undefined) { setDialog(null); setReported(true); }
              }}
            >
              {t('tradeCard.reportSubmit')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground-2">{t('tradeCard.reportText')}</p>
        <TextArea value={reportText} onChange={(e) => setReportText(e.target.value)} maxLength={2000} className="min-h-32" />
        <ErrorBox error={action.error} />
      </Modal>
    </section>
    </div>
  );
}
