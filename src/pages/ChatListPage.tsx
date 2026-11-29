// قائمة المحادثات (02 §6.1): كل صفقة = محادثة، الأحدث أولاً
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMe } from '../auth/AuthProvider';
import { preview } from '../components/chat';
import { Avatar, TopBar } from '../components/common';
import { CountBadge, Empty, ErrorBox, Loading, VerifiedMark, cx } from '../components/ui';
import { useDebouncedRealtime } from '../hooks/AppData';
import { useAsync } from '../hooks/useAsync';
import { must, rpc } from '../lib/api';
import { fmtDate, fmtTime } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { MessageType, ProfileLite, TradeStatus } from '../lib/types';
import { textDir } from '../lib/textDir';

type Conversation = {
  trade_id: string;
  last_type: MessageType | null;
  last_body: string | null;
  last_system_event: string | null;
  last_sender_id: string | null;
  last_at: string;
  unread: number;
};

const STATUS_DOT: Record<TradeStatus, string> = {
  active: 'bg-emerald-500',
  completed: 'bg-sky-500',
  rejected: 'bg-red-500',
  cancelled: 'bg-muted',
  expired: 'bg-amber-500',
};

export function ChatListPage() {
  const { t, i18n } = useTranslation();
  const me = useMe();

  const { data, error, loading, reload } = useAsync(async () => {
    const convs = await rpc<Conversation[]>('my_conversations');
    if (!convs.length) return { convs, trades: {}, people: {} };
    const trades = must(await supabase.from('trades').select('id, owner_id, taker_id, status').in('id', convs.map((c) => c.trade_id))) as { id: string; owner_id: string; taker_id: string; status: TradeStatus }[];
    const otherIds = [...new Set(trades.map((tr) => (tr.owner_id === me.id ? tr.taker_id : tr.owner_id)))];
    const people = must(await supabase.from('profiles').select('id, username, full_name, status, rating_avg, rating_count, completed_trades').in('id', otherIds)) as ProfileLite[];
    return {
      convs,
      trades: Object.fromEntries(trades.map((tr) => [tr.id, tr])),
      people: Object.fromEntries(people.map((p) => [p.id, p])),
    };
  }, [me.id]);

  useDebouncedRealtime(['messages', 'trades'], reload);

  const timeLabel = (iso: string) => {
    const d = new Date(iso);
    return d.toDateString() === new Date().toDateString() ? fmtTime(iso, i18n.language) : fmtDate(iso, i18n.language);
  };

  return (
    <>
      <TopBar title={t('chat.title')} />
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : !data?.convs.length ? <Empty>{t('chat.empty')}</Empty> : (
        <ul className="divide-y divide-border bg-surface">
          {data.convs.map((c) => {
            const tr = data.trades[c.trade_id];
            if (!tr) return null;
            const other = data.people[tr.owner_id === me.id ? tr.taker_id : tr.owner_id];
            const last = c.last_type === 'system'
              ? t(`system.${c.last_system_event}`, { owner: tr.owner_id === me.id ? t('common.you') : other?.full_name, taker: tr.taker_id === me.id ? t('common.you') : other?.full_name })
              : c.last_type ? `${c.last_sender_id === me.id ? `${t('common.you')}: ` : ''}${preview({ type: c.last_type, body: c.last_body }, t)}` : '';
            return (
              <li key={c.trade_id}>
                <Link to={`/chat/${c.trade_id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                  <span className="relative">
                    <Avatar name={other?.full_name ?? '?'} />
                    <span className={cx('absolute -bottom-0.5 -end-0.5 size-3.5 rounded-full ring-2 ring-white', STATUS_DOT[tr.status])} title={t(`tradeStatus.${tr.status}`)} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 font-semibold text-foreground">
                        <span className="truncate">{other?.full_name}</span>
                        {other && <VerifiedMark status={other.status} />}
                      </span>
                      <span className={cx('ltr-nums shrink-0 text-xs', c.unread ? 'font-semibold text-success' : 'text-muted')}>{timeLabel(c.last_at)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span dir={textDir(c.last_body)} className="truncate text-start text-sm text-muted">{last}</span>
                      {c.unread > 0 && <CountBadge n={c.unread} />}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
