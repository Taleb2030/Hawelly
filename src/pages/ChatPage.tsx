// شاشة المحادثة (02 §6.2): مثل واتساب، كل صفقة = محادثة (A8).
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useMe } from '../auth/AuthProvider';
import { Composer, MessageBubble, type ChatMessage } from '../components/chat';
import { Avatar, TopBar } from '../components/common';
import { LockIcon } from '../components/icons';
import { ImageViewer } from '../components/ImageViewer';
import { TradeCard } from '../components/TradeCard';
import { Empty, ErrorBox, Loading, Stars, VerifiedMark, cx } from '../components/ui';
import { useAppData, useRealtime } from '../hooks/AppData';
import { must, rpc, signedUrls, toAppError, uploadFile, type AppError } from '../lib/api';
import { fmtDate, fmtTime } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { Currency, Message, ProfileLite, Trade } from '../lib/types';
import type { Recording } from '../services/recorder';

/** لون النقطة بجانب رسائل النظام */
const SYSTEM_DOT: Record<string, string> = {
  trade_completed: 'bg-success',
  owner_confirmed: 'bg-success',
  taker_confirmed: 'bg-success',
  trade_rejected: 'bg-danger',
  trade_cancelled: 'bg-danger',
  trade_expired: 'bg-warning',
};

const MSG_COLUMNS = 'id, trade_id, sender_id, type, body, media_path, duration_sec, reply_to_id, system_event, read_at, created_at';

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function ChatPage() {
  const { tradeId = '' } = useParams();
  const me = useMe();
  const { t, i18n } = useTranslation();
  const { online, refreshCounts } = useAppData();

  const [trade, setTrade] = useState<Trade | null>(null);
  const [have, setHave] = useState<Currency>('RUB');
  const [other, setOther] = useState<ProfileLite | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [outbox, setOutbox] = useState<Record<string, ChatMessage>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [typing, setTyping] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);

  const blobs = useRef<Record<string, { blob: Blob; type: string; uploaded: boolean }>>({});
  const outboxRef = useRef(outbox);
  outboxRef.current = outbox;
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const forceScroll = useRef(true);
  const channel = useRef<RealtimeChannel | null>(null);
  const lastTypingSent = useRef(0);
  const typingTimer = useRef<number | undefined>(undefined);

  // ───── التحميل ─────

  const fetchUrls = useCallback(async (paths: (string | null)[]) => {
    const missing = paths.filter((p): p is string => !!p);
    if (!missing.length) return;
    try {
      const map = await signedUrls('chat-media', missing);
      setUrls((u) => ({ ...map, ...u }));
    } catch {
      /* تظهر بدون صورة، وتُعاد المحاولة مع الرسائل التالية */
    }
  }, []);

  const markRead = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const n = await rpc<number>('mark_messages_read', { p_trade_id: tradeId });
      if (n) refreshCounts();
    } catch {
      /* ليس مهماً */
    }
  }, [tradeId, refreshCounts]);

  const loadTrade = useCallback(async () => {
    const tr = must(await supabase.from('trades').select('*').eq('id', tradeId).maybeSingle()) as Trade | null;
    setTrade(tr);
    return tr;
  }, [tradeId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tr = await loadTrade();
      if (!tr) return;
      const otherId = tr.owner_id === me.id ? tr.taker_id : tr.owner_id;
      const [offer, prof, msgs] = await Promise.all([
        supabase.from('offers').select('have_currency').eq('id', tr.offer_id).single(),
        supabase.from('profiles').select('id, username, full_name, status, rating_avg, rating_count, completed_trades').eq('id', otherId).single(),
        supabase.from('messages').select(MSG_COLUMNS).eq('trade_id', tradeId).order('created_at'),
      ]);
      setHave((must(offer) as { have_currency: Currency }).have_currency);
      setOther(must(prof) as ProfileLite);
      const list = must(msgs) as Message[];
      setMessages(list);
      forceScroll.current = true;
      fetchUrls(list.map((m) => m.media_path));
      markRead();
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setLoading(false);
    }
  }, [tradeId, me.id, loadTrade, fetchUrls, markRead]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && markRead();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [markRead]);

  // ───── Realtime ─────

  useRealtime('messages', (p) => {
    const row = (p.new ?? {}) as Message;
    if (row.trade_id !== tradeId) return;
    if (p.eventType === 'INSERT') {
      setMessages((ms) => (ms.some((m) => m.id === row.id) ? ms : [...ms, row]));
      setOutbox((o) => { if (!o[row.id]) return o; const n = { ...o }; delete n[row.id]; return n; });
      if (row.media_path && !blobs.current[row.id]) fetchUrls([row.media_path]);
      if (row.sender_id && row.sender_id !== me.id) {
        setTyping(false);
        markRead();
      }
    } else if (p.eventType === 'UPDATE') {
      setMessages((ms) => ms.map((m) => (m.id === row.id ? { ...m, ...row } : m)));
    }
  });

  // تأكيد الطرف الآخر، انتهاء المهلة... تتحدث البطاقة فوراً
  useRealtime('trades', (p) => {
    const row = p.new as Trade | undefined;
    if (row?.id === tradeId) setTrade((tr) => ({ ...(tr ?? row), ...row }));
  });

  // "يكتب الآن...": Broadcast على قناة خاصة trade:{id} (لا يُخزَّن)
  useEffect(() => {
    const ch = supabase.channel(`trade:${tradeId}`, { config: { private: true, broadcast: { self: false } } });
    ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
      if ((payload as { user?: string })?.user === me.id) return;
      setTyping(true);
      window.clearTimeout(typingTimer.current);
      typingTimer.current = window.setTimeout(() => setTyping(false), 3000);
    }).subscribe();
    channel.current = ch;
    return () => {
      window.clearTimeout(typingTimer.current);
      channel.current = null;
      supabase.removeChannel(ch);
    };
  }, [tradeId, me.id]);

  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current < 2000) return; // مرة كل ثانيتين
    lastTypingSent.current = now;
    channel.current?.send({ type: 'broadcast', event: 'typing', payload: { user: me.id } });
  }, [me.id]);

  // ───── الإرسال (مع إعادة المحاولة عند انقطاع الإنترنت) ─────

  const deliver = useCallback(async (m: ChatMessage) => {
    setOutbox((o) => ({ ...o, [m.id]: { ...m, local: { ...m.local, status: 'sending' } } }));
    try {
      const b = blobs.current[m.id];
      if (b && !b.uploaded && m.media_path) {
        await uploadFile('chat-media', m.media_path, b.blob, b.type);
        b.uploaded = true;
      }
      const { data, error: insertError } = await supabase.from('messages').insert({
        id: m.id, trade_id: m.trade_id, sender_id: me.id, type: m.type, body: m.body,
        media_path: m.media_path, duration_sec: m.duration_sec, reply_to_id: m.reply_to_id,
      }).select(MSG_COLUMNS).single();
      let row = data as Message | null;
      if (insertError) {
        const err = toAppError(insertError);
        if (err.code !== 'DUPLICATE') throw err; // التكرار يعني أنها وصلت من قبل
        row = must(await supabase.from('messages').select(MSG_COLUMNS).eq('id', m.id).single()) as Message;
      }
      if (row) {
        const saved = row;
        setMessages((ms) => (ms.some((x) => x.id === saved.id) ? ms : [...ms, saved]));
        if (m.local?.previewUrl && saved.media_path) setUrls((u) => ({ ...u, [saved.media_path!]: m.local!.previewUrl! }));
      }
      setOutbox((o) => { const n = { ...o }; delete n[m.id]; return n; });
      delete blobs.current[m.id];
    } catch {
      setOutbox((o) => ({ ...o, [m.id]: { ...m, local: { ...m.local, status: 'failed' } } }));
    }
  }, [me.id]);

  // عاد الاتصال: نعيد إرسال ما فشل
  useEffect(() => {
    if (!online) return;
    Object.values(outboxRef.current).filter((m) => m.local?.status === 'failed').forEach(deliver);
  }, [online, deliver]);

  const newLocal = (fields: Partial<ChatMessage>): ChatMessage => {
    const id = crypto.randomUUID();
    const m: ChatMessage = {
      id, trade_id: tradeId, sender_id: me.id, type: 'text', body: null, media_path: null, duration_sec: null,
      reply_to_id: replyTo?.id ?? null, system_event: null, read_at: null, created_at: new Date().toISOString(),
      local: { status: 'sending' }, ...fields,
    };
    setReplyTo(null);
    forceScroll.current = true;
    return m;
  };

  const sendText = (text: string) => deliver(newLocal({ type: 'text', body: text }));

  const sendMedia = (type: 'image' | 'voice', blob: Blob, contentType: string, ext: string, duration?: number) => {
    const m = newLocal({ type });
    m.media_path = `${tradeId}/${m.id}.${ext}`;
    m.duration_sec = duration ?? null;
    m.local = { status: 'sending', previewUrl: URL.createObjectURL(blob) };
    blobs.current[m.id] = { blob, type: contentType, uploaded: false };
    deliver(m);
  };

  // ───── العرض ─────

  const all = useMemo(() => {
    const pending = Object.values(outbox).filter((o) => !messages.some((m) => m.id === o.id));
    return [...messages, ...pending].sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [messages, outbox]);
  const byId = useMemo(() => Object.fromEntries(all.map((m) => [m.id, m])), [all]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (forceScroll.current || nearBottom.current) {
      el.scrollTop = el.scrollHeight;
      forceScroll.current = false;
    }
  }, [all.length, loading, typing]);

  const jump = (id: string) => {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlight(id);
    window.setTimeout(() => setHighlight(null), 1500);
  };

  if (loading && !trade) return <div className="flex h-dvh flex-col"><TopBar back="/chat" title="" /><Loading /></div>;
  if (!trade) {
    return (
      <div className="flex h-dvh flex-col">
        <TopBar back="/chat" title={t('chat.title')} />
        {error ? <div className="p-4"><ErrorBox error={error} onRetry={load} /></div> : <Empty>{t('common.notFound')}</Empty>}
      </div>
    );
  }

  const isOwner = trade.owner_id === me.id;
  const otherName = other?.full_name ?? '';
  const nameOf = (id: string | null) => (id === me.id ? t('common.you') : otherName);
  const systemText = (m: ChatMessage) => t(`system.${m.system_event}`, {
    owner: isOwner ? t('common.you') : otherName,
    taker: isOwner ? otherName : t('common.you'),
    defaultValue: m.system_event ?? '',
  });
  const dayLabel = (iso: string) => {
    if (dayKey(iso) === dayKey(new Date().toISOString())) return t('chat.today');
    if (dayKey(iso) === dayKey(new Date(Date.now() - 86_400_000).toISOString())) return t('chat.yesterday');
    return fmtDate(iso, i18n.language);
  };

  return (
    <div className="flex h-dvh flex-col chat-wallpaper">
      <TopBar
        back="/chat"
        title={
          other ? (
            <Link to={`/u/${other.id}`} className="flex min-w-0 items-center gap-2">
              <Avatar name={other.full_name} size="sm" />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 truncate text-base">{other.full_name} <VerifiedMark status={other.status} /></span>
                <span className="block text-xs font-normal">
                  {typing ? <span className="text-success">{t('chat.typing')}</span> : <Stars avg={other.rating_avg} count={other.rating_count} />}
                </span>
              </span>
            </Link>
          ) : ''
        }
      />
      <TradeCard trade={trade} have={have} meId={me.id} otherName={otherName} onChanged={loadTrade} />

      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
        className="flex-1 overflow-y-auto overscroll-contain px-3 pt-2 pb-3"
      >
        <div className="mx-auto my-2 flex max-w-xs items-start gap-2 rounded-2xl bg-accent-soft/95 px-3 py-2 text-xs leading-relaxed text-accent-text shadow-sm"><LockIcon className="mt-0.5 size-3.5 shrink-0" />{t('chat.start')}</div>
        {error && <ErrorBox error={error} onRetry={load} />}
        {all.map((m, i) => {
          const prev = all[i - 1];
          const newDay = i === 0 || dayKey(prev.created_at) !== dayKey(m.created_at);
          // مجموعة: رسائل متتالية من نفس الشخص خلال دقيقتين
          const first = newDay || !prev || prev.sender_id !== m.sender_id || prev.type === 'system'
            || new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 120_000;
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="sticky top-1 z-[1] flex justify-center py-2">
                  <span className="rounded-full bg-surface/90 px-3 py-1 text-xs font-medium text-foreground-2 shadow-sm ring-1 ring-border/50 backdrop-blur">{dayLabel(m.created_at)}</span>
                </div>
              )}
              <div id={`msg-${m.id}`} className={cx('rounded-xl transition-colors duration-500', first ? 'mt-2' : 'mt-0.5', highlight === m.id && 'bg-primary/15')}>
                {m.type === 'system' ? (
                  <div className="flex justify-center py-1">
                    <span className="flex items-center gap-1.5 rounded-full bg-surface/85 px-3 py-1 text-xs text-foreground-2 shadow-sm ring-1 ring-border/50 backdrop-blur">
                      <span className={cx('size-1.5 rounded-full', SYSTEM_DOT[m.system_event ?? ''] ?? 'bg-primary')} />
                      <span className="font-medium">{systemText(m)}</span> · <span className="ltr-nums">{fmtTime(m.created_at, i18n.language)}</span>
                    </span>
                  </div>
                ) : (
                  <MessageBubble
                    m={m}
                    mine={m.sender_id === me.id}
                    first={first}
                    mediaUrl={m.media_path ? urls[m.media_path] ?? m.local?.previewUrl : undefined}
                    replied={m.reply_to_id ? byId[m.reply_to_id] : undefined}
                    repliedName={m.reply_to_id ? nameOf(byId[m.reply_to_id]?.sender_id ?? null) : undefined}
                    senderName={nameOf(m.sender_id)}
                    onReply={setReplyTo}
                    onJump={jump}
                    onRetry={deliver}
                    onImage={setViewer}
                  />
                )}
              </div>
            </Fragment>
          );
        })}
      </div>

      <Composer
        replyTo={replyTo}
        replyName={replyTo ? nameOf(replyTo.sender_id) : ''}
        onCancelReply={() => setReplyTo(null)}
        onSendText={sendText}
        onSendImage={(blob, type, ext) => sendMedia('image', blob, type, ext)}
        onSendVoice={(rec: Recording) => sendMedia('voice', rec.blob, rec.type, rec.ext, rec.durationSec)}
        onTyping={sendTyping}
      />
      <ImageViewer src={viewer} onClose={() => setViewer(null)} />
    </div>
  );
}
