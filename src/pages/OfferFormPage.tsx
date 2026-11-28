// عرض جديد / تعديل عرض (02 §5.1، A10). للموثَّقين فقط.
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMe } from '../auth/AuthProvider';
import { TopBar } from '../components/common';
import { Amount, Button, Card, ErrorBox, Field, Input, Loading, Notice, Segmented, TextArea, cx } from '../components/ui';
import { useAction, useAsync } from '../hooks/useAsync';
import { must, rpc } from '../lib/api';
import { canTrade } from '../lib/canTrade';
import { counterAmount, fmtNumber, otherCurrency, parseAmount } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { Currency, Offer } from '../lib/types';

export function OfferFormPage() {
  const { offerId } = useParams();
  const me = useMe();
  const editing = !!offerId;

  const { data: existing, loading, error } = useAsync(async () => {
    if (!offerId) return null;
    return must(await supabase.from('offers').select('*').eq('id', offerId).eq('owner_id', me.id).maybeSingle()) as (Offer & { note: string | null }) | null;
  }, [offerId, me.id]);

  if (!canTrade(me)) return <Navigate to="/profile/verify" replace />;
  if (editing && loading) return <Loading />;
  if (editing && error) return <div className="p-4"><ErrorBox error={error} /></div>;
  return <OfferForm existing={editing ? existing : null} editing={editing} />;
}

function OfferForm({ existing, editing }: { existing: (Offer & { note: string | null }) | null; editing: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [have, setHave] = useState<Currency>(existing?.have_currency ?? 'RUB');
  const [amountText, setAmountText] = useState(existing ? String(existing.total_amount) : '');
  const [rateText, setRateText] = useState(existing ? String(existing.rate) : '');
  const [partial, setPartial] = useState(existing?.allow_partial ?? false);
  const [note, setNote] = useState(existing?.note ?? '');
  const { busy, error, run } = useAction();

  useEffect(() => {
    if (existing) setHave(existing.have_currency);
  }, [existing]);

  if (editing && (!existing || existing.status !== 'open')) {
    return (
      <>
        <TopBar back="/trade" title={t('offerForm.titleEdit')} />
        <div className="p-4"><Notice tone="warning">{t('offerForm.notEditable')}</Notice></div>
      </>
    );
  }

  const amount = parseAmount(amountText);
  const rate = parseAmount(rateText);
  const done = existing ? Number(existing.total_amount) - Number(existing.remaining_amount) : 0;
  const amountOk = Number.isFinite(amount) && amount > done && amount > 0;
  const rateOk = Number.isFinite(rate) && rate > 0;
  const other = otherCurrency(have);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!amountOk || !rateOk) return;
    const ok = await run(async () => {
      if (editing && existing) {
        await rpc('update_offer', { p_offer_id: existing.id, p_rate: rate, p_total_amount: amount, p_allow_partial: partial, p_note: note });
      } else {
        await rpc('create_offer', { p_have_currency: have, p_rate: rate, p_total_amount: amount, p_allow_partial: partial, p_note: note });
      }
      return true;
    });
    if (ok) navigate('/trade?tab=offers', { replace: true, state: { flash: editing ? t('trade.updated') : t('trade.published') } });
  };

  return (
    <>
      <TopBar back="/trade" title={editing ? t('offerForm.titleEdit') : t('offerForm.titleNew')} />
      <form onSubmit={submit} className="space-y-4 p-4">
        <Card>
          <div className="space-y-4">
            {!editing && (
              <div className="space-y-2">
                <span className="text-sm font-medium text-foreground-2">{t('offerForm.have')}</span>
                <Segmented<Currency> value={have} onChange={setHave} options={[{ key: 'RUB', label: t('currency.RUB') }, { key: 'UM', label: t('currency.UM') }]} />
                <p className="text-xs text-muted">{t('offerForm.wantAuto', { currency: t(`currency.${other}`) })}</p>
              </div>
            )}

            <Field
              label={t('offerForm.amount', { currency: t(`currency.${have}`) })}
              error={amountText && !amountOk ? (done > 0 ? t('offerForm.alreadyTraded', { amount: fmtNumber(done) }) : t('errors.INVALID_AMOUNT')) : undefined}
            >
              {(id) => <Input id={id} value={amountText} onChange={(e) => setAmountText(e.target.value)} inputMode="decimal" dir="ltr" placeholder="0" className="text-lg font-semibold" />}
            </Field>
            {amountOk && have === 'UM' && <Amount value={amount} currency="UM" className="-mt-2 text-sm" />}

            <div className="space-y-1">
              <span className="text-sm font-medium text-foreground-2">{t('offerForm.rate')}</span>
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-sm text-foreground-2">{t('offerForm.ratePrefix')}</span>
                <Input value={rateText} onChange={(e) => setRateText(e.target.value)} inputMode="decimal" dir="ltr" placeholder="4.5" className="text-lg font-semibold" />
                <span className="shrink-0 text-sm text-foreground-2">{t('offerForm.rateSuffix')}</span>
              </div>
              <p className={cx('text-xs', rateText && !rateOk ? 'text-danger' : 'text-muted')}>{rateText && !rateOk ? t('errors.INVALID_RATE') : t('offerForm.rateHint')}</p>
            </div>

            {amountOk && rateOk && (
              <div className="flex items-start justify-between gap-2 rounded-xl bg-primary-soft p-3 ring-1 ring-primary-soft">
                <span className="text-sm text-foreground-2">{t('offerForm.total')}</span>
                <Amount value={counterAmount(have, amount, rate)} currency={other} className="items-end text-end" />
              </div>
            )}
          </div>
        </Card>

        <Card>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium text-foreground-2">{t('offerForm.mode')}</legend>
            {[
              { value: false, label: t('offerForm.onePayment'), hint: t('offerForm.onePaymentHint') },
              { value: true, label: t('offerForm.partial'), hint: t('offerForm.partialHint') },
            ].map((o) => (
              <label key={String(o.value)} className={cx('flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1', partial === o.value ? 'bg-primary-soft ring-primary' : 'ring-border')}>
                <input type="radio" name="mode" checked={partial === o.value} onChange={() => setPartial(o.value)} className="mt-1 accent-primary" />
                <span>
                  <span className="block text-sm font-semibold">{o.label}</span>
                  <span className="block text-xs text-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </Card>

        <Card>
          <Field label={<>{t('offerForm.note')} <span className="text-muted">({t('common.optional')})</span></>} hint={<span className="ltr-nums">{note.length}/200</span>}>
            {(id) => <TextArea id={id} value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={t('offerForm.notePlaceholder')} maxLength={200} className="min-h-20" />}
          </Field>
        </Card>

        <ErrorBox error={error} />
        <Button type="submit" variant="primary" className="w-full py-3" loading={busy} disabled={!amountOk || !rateOk}>
          {editing ? t('offerForm.save') : t('offerForm.publish')}
        </Button>
      </form>
    </>
  );
}
