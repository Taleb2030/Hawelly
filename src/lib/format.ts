// تنسيق الأرقام والتواريخ. الأرقام غربية (0-9) في كل اللغات (A16).
import type { Currency } from './types';

export function localeFor(lang: string): string {
  if (lang === 'en') return 'en-GB';
  if (lang === 'fr') return 'fr-FR-u-nu-latn';
  return 'ar-u-nu-latn';
}

export function fmtNumber(n: number | string | null | undefined, maxFraction = 2): string {
  const v = typeof n === 'string' ? Number(n) : n ?? 0;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: maxFraction }).format(v);
}

/** الأوقية الجديدة = القديمة ÷ 10 (A1) */
export const toNewUm = (oldUm: number | string) => Number(oldUm) / 10;

export function fmtDateTime(iso: string | null | undefined, lang: string): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(localeFor(lang), {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}

export function fmtDate(iso: string | null | undefined, lang: string): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(localeFor(lang), { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(iso));
}

export function fmtTime(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(localeFor(lang), { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export const otherCurrency = (c: Currency): Currency => (c === 'RUB' ? 'UM' : 'RUB');

/** wa.me يحتاج الرقم بدون + */
export const whatsappLink = (phone: string) => `https://wa.me/${phone.replace(/[^0-9]/g, '')}`;

export const shortId = (id: string | null | undefined) => (id ? id.slice(0, 8) : '—');

/** "منذ 5 دقائق" بلغة المستخدم */
export function fmtAgo(iso: string, lang: string): string {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(localeFor(lang), { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

/** mm:ss */
export function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** المبلغ المقابل (01 §2 trades): RUB × السعر = UM، و UM ÷ السعر = RUB */
export function counterAmount(have: Currency, amount: number, rate: number): number {
  if (!rate || !amount) return 0;
  return Math.round((have === 'RUB' ? amount * rate : amount / rate) * 100) / 100;
}

/**
 * يقبل الأرقام العربية، والفاصلة العشرية العربية (٫) أو الفرنسية (4,5)،
 * وفواصل الآلاف (40,000). يرجع رقماً أو NaN.
 */
export function parseAmount(input: string): number {
  let s = input
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\s_'٬]/g, '')
    .replace(/٫/g, '.');
  if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return NaN;
  return Number(s);
}
