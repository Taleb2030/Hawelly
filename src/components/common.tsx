// مكوّنات خاصة بموقع المستخدمين
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { fmtClock } from '../lib/format';
import { useStaggerIn } from '../lib/motion';
import { BackIcon } from './icons';
import { Spinner, cx } from './ui';

/** رأس الصفحة مع زر رجوع اختياري */
export function TopBar({ title, back, actions }: { title: ReactNode; back?: boolean | string; actions?: ReactNode }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  return (
    <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-surface/95 px-3 py-3 backdrop-blur">
      {back && (
        <button
          onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
          className="rounded-full p-1.5 text-foreground-2 hover:bg-surface-2"
          aria-label={t('common.back')}
        >
          <BackIcon className="size-5 rtl:rotate-180" />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate text-lg font-bold text-foreground">{title}</h1>
      {actions}
    </header>
  );
}

/** عدّاد تنازلي حتى expires_at. onExpire مرة واحدة. */
export function Countdown({ until, onExpire, className }: { until: string; onExpire?: () => void; className?: string }) {
  const end = new Date(until).getTime();
  const [left, setLeft] = useState(() => Math.max(0, (end - Date.now()) / 1000));
  const fired = useRef(false);
  useEffect(() => {
    fired.current = false;
    const tick = () => {
      const s = Math.max(0, (end - Date.now()) / 1000);
      setLeft(s);
      if (s <= 0 && !fired.current) {
        fired.current = true;
        onExpire?.();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [end]);
  const urgent = left < 300;
  return <span className={cx('ltr-nums font-mono font-semibold tabular-nums', urgent ? 'text-danger' : 'text-foreground', className)}>{fmtClock(left)}</span>;
}

/** اسحب للأسفل لإعادة التحميل (للهاتف) */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: ReactNode }) {
  const { t } = useTranslation();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);
  const THRESHOLD = 70;

  return (
    <div
      onTouchStart={(e) => { start.current = window.scrollY <= 0 && !busy ? e.touches[0].clientY : null; }}
      onTouchMove={(e) => {
        if (start.current === null) return;
        const dy = e.touches[0].clientY - start.current;
        setPull(dy > 0 ? Math.min(dy * 0.5, 110) : 0);
      }}
      onTouchEnd={async () => {
        if (start.current === null) return;
        start.current = null;
        if (pull >= THRESHOLD) {
          setBusy(true);
          setPull(48);
          try { await onRefresh(); } finally { setBusy(false); setPull(0); }
        } else {
          setPull(0);
        }
      }}
    >
      <div className="flex items-end justify-center overflow-hidden text-xs text-muted transition-[height]" style={{ height: pull }}>
        <span className="flex items-center gap-2 pb-2">
          {busy ? <Spinner className="size-4" /> : pull >= THRESHOLD ? t('common.releaseToRefresh') : t('common.pullToRefresh')}
        </span>
      </div>
      {children}
    </div>
  );
}

/** صورة رمزية بالحرف الأول من الاسم */
export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const letter = (name.trim()[0] ?? '?').toUpperCase();
  const s = size === 'lg' ? 'size-16 text-2xl' : size === 'sm' ? 'size-9 text-sm' : 'size-11 text-base';
  return <span className={cx('inline-flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-bold text-link', s)}>{letter}</span>;
}

/** قائمة تظهر عناصرها بالتتابع عند أول عرض (GSAP، وتتوقف عند "تقليل الحركة") */
export function AnimatedList({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useStaggerIn(ref, true);
  return <div ref={ref} className={className}>{children}</div>;
}
