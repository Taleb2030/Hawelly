// بطاقة العرض + نافذة بدء الصفقة (02 §4)
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMe } from '../auth/AuthProvider';
import { useAction } from '../hooks/useAsync';
import { rpc } from '../lib/api';
import { canTrade } from '../lib/canTrade';
import { counterAmount, fmtAgo, fmtNumber, otherCurrency, parseAmount } from '../lib/format';
import type { Offer, ProfileLite } from '../lib/types';
import { Avatar } from './common';
import { Amount, Badge, Button, ErrorBox, Input, Modal, Notice, Stars, VerifiedMark, cx } from './ui';
import { textDir } from '../lib/textDir';

export type OfferWithOwner = Offer & { note: string | null; created_at: string; owner: ProfileLite | null };

export const OFFER_SELECT = 'id, owner_id, have_currency, want_currency, rate, total_amount, remaining_amount, allow_partial, status, note, created_at, owner:profiles(id, username, full_name, status, rating_avg, rating_count, completed_trades)';

export function OfferCard({ offer, onOpen, highlight }: { offer: OfferWithOwner; onOpen: (o: OfferWithOwner) => void; highlight?: boolean }) {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const mine = offer.owner_id === me.id;
  const locked = offer.status === 'locked';
  const clickable = !mine && !locked && offer.status === 'open';
  const owner = offer.owner;

  return (
    <article
      id={`offer-${offer.id}`}
      onClick={() => clickable && onOpen(offer)}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={(e) => clickable && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen(offer))}
      className={cx(
        'group relative overflow-hidden rounded-card bg-surface p-4 shadow-card ring-1 transition duration-200',
        clickable ? 'cursor-pointer ring-border/70 hover:-translate-y-0.5 hover:ring-primary/60 focus-visible:outline-2 focus-visible:outline-primary active:scale-[0.99]' : 'ring-border/70',
        locked && 'opacity-55 saturate-50',
        highlight && 'ring-2 ring-primary',
      )}
    >
      {/* شريط لوني صغير على جانب البطاقة حسب العملة */}
      <span aria-hidden className={cx('absolute inset-y-4 start-0 w-1 rounded-e-full', offer.have_currency === 'RUB' ? 'bg-primary' : 'bg-accent')} />

      <header className="mb-3 flex items-center justify-between gap-2">
        {owner && (
          <Link to={`/u/${owner.id}`} onClick={(e) => e.stopPropagation()} className="flex min-w-0 items-center gap-2.5">
            <Avatar name={owner.full_name} size="sm" />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 font-semibold text-foreground">
                <span className="truncate">{owner.full_name}</span>
                <VerifiedMark status={owner.status} />
              </span>
              <span className="flex items-center gap-2 text-xs text-muted">
                <Stars avg={owner.rating_avg} count={owner.rating_count} />
                <span>{t('home.trades', { count: owner.completed_trades })}</span>
              </span>
            </span>
          </Link>
        )}
        <div className="flex shrink-0 flex-col items-end gap-1">
          {mine && <Badge tone="blue">{t('home.myOffer')}</Badge>}
          {locked && <Badge tone="amber">{t('home.locked')}</Badge>}
        </div>
      </header>

      <div className="flex items-end justify-between gap-3">
        <Amount value={offer.remaining_amount} currency={offer.have_currency} className="text-2xl tracking-tight" />
        <span className="shrink-0 rounded-full bg-accent-soft px-3 py-1.5 text-sm font-bold text-accent-text">
          {t('home.rate', { rate: fmtNumber(offer.rate, 4) })}
        </span>
      </div>

      <footer className="mt-3 flex items-center justify-between gap-2 text-xs">
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={offer.allow_partial ? 'teal' : 'slate'}>{offer.allow_partial ? t('home.partial') : t('home.onePayment')}</Badge>
          <span className="text-muted">{fmtAgo(offer.created_at, i18n.language)}</span>
        </span>
        {clickable && (
          <span className="flex items-center gap-1 font-semibold text-link opacity-80 transition group-hover:opacity-100">
            {t('home.start')}
            <svg viewBox="0 0 24 24" className="size-4 rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
          </span>
        )}
      </footer>
      {offer.note && <p dir={textDir(offer.note)} className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-start text-sm text-foreground-2">{offer.note}</p>}
    </article>
  );
}

/** نافذة سفلية لبدء الصفقة. غير الموثَّق يرى رسالة "يجب توثيق حسابك أولاً". */
export function StartTradeSheet({ offer, onClose, onTaken }: { offer: OfferWithOwner | null; onClose: () => void; onTaken?: () => void }) {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    if (offer) {
      setInput(offer.allow_partial ? '' : String(offer.remaining_amount));
      setError(null);
    }
  }, [offer, setError]);

  if (!offer) return null;

  if (!canTrade(me)) {
    return (
      <Modal open onClose={onClose} title={t('startTrade.verifyFirst')}>
        <p className="text-sm text-foreground-2">{t('startTrade.verifyFirstText')}</p>
        {me.status === 'pending'
          ? <Notice tone="warning">{t('statusBar.pending')}</Notice>
          : <Button variant="primary" className="w-full" onClick={() => navigate('/profile/verify')}>{t('startTrade.verifyNow')}</Button>}
      </Modal>
    );
  }

  const remaining = Number(offer.remaining_amount);
  const amount = offer.allow_partial ? parseAmount(input) : remaining;
  const valid = Number.isFinite(amount) && amount > 0 && amount <= remaining;
  const other = otherCurrency(offer.have_currency);
  const send = valid ? counterAmount(offer.have_currency, amount, Number(offer.rate)) : 0;

  const start = async () => {
    const tradeId = await run(() => rpc<string>('start_trade', { p_offer_id: offer.id, p_amount: amount }));
    if (tradeId) {
      onClose();
      navigate(`/chat/${tradeId}`); // تُفتح المحادثة مباشرة
    } else {
      onTaken?.();
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t('startTrade.title', { name: offer.owner?.full_name ?? '' })}
      footer={<Button variant="primary" className="w-full py-3" loading={busy} disabled={!valid} onClick={start}>{t('startTrade.submit')}</Button>}
    >
      <div className="space-y-1">
        <label className="text-sm font-medium text-foreground-2">{t('startTrade.amount', { currency: t(`currency.${offer.have_currency}`) })}</label>
        {offer.allow_partial ? (
          <div className="flex gap-2">
            <Input value={input} onChange={(e) => setInput(e.target.value)} inputMode="decimal" dir="ltr" placeholder="0" className="text-lg font-semibold" autoFocus />
            <Button type="button" onClick={() => setInput(String(remaining))}>{t('startTrade.all')}</Button>
          </div>
        ) : (
          <div className="rounded-lg bg-surface-2 px-3 py-2 text-lg font-semibold"><span className="ltr-nums">{fmtNumber(remaining)}</span></div>
        )}
        <p className="text-xs text-muted">
          {offer.allow_partial ? <span>{t('startTrade.max', { max: fmtNumber(remaining) })}</span> : t('startTrade.fixed')}
        </p>
      </div>

      {valid && (
        <div className="space-y-2 rounded-xl bg-primary-soft p-3 ring-1 ring-primary-soft">
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm text-foreground-2">{t('startTrade.receive')}</span>
            <Amount value={amount} currency={offer.have_currency} className="items-end text-end" />
          </div>
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm text-foreground-2">{t('startTrade.send')}</span>
            <Amount value={send} currency={other} className="items-end text-end" />
          </div>
          <p className="text-xs text-muted">{t('home.rate', { rate: fmtNumber(offer.rate, 4) })}</p>
        </div>
      )}

      <Notice tone="warning">{t('startTrade.notice')}</Notice>
      <ErrorBox error={error} />
    </Modal>
  );
}
