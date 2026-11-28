// مكوّنات المحادثة (02 §6.2): الفقاعة، مشغّل الصوت، شريط الكتابة.
// لا يوجد خيار حذف أو تعديل إطلاقاً.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fmtClock, fmtTime } from '../lib/format';
import type { Message } from '../lib/types';
import { compressImage, pickImages } from '../services/camera';
import { MAX_VOICE_BYTES, MAX_VOICE_SECONDS, RecorderError, VoiceRecorder, type Recording } from '../services/recorder';
import { CameraIcon, ClipIcon, ClockIcon, CloseIcon, MicIcon, PauseIcon, PlayIcon, ReplyIcon, SendIcon } from './icons';
import { Spinner, cx, useErrorText } from './ui';

export type LocalState = { status: 'sending' | 'failed'; previewUrl?: string };
export type ChatMessage = Message & { local?: LocalState };

// ───────────── مشغّل الرسالة الصوتية ─────────────

export function VoicePlayer({ src, duration, mine }: { src?: string; duration: number | null; mine: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [current, setCurrent] = useState(0);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => setPlaying(false));
    else a.pause();
  };

  return (
    <div className="flex w-56 max-w-full items-center gap-2" dir="ltr">
      <button
        type="button"
        onClick={toggle}
        disabled={!src}
        className={cx('flex size-9 shrink-0 items-center justify-center rounded-full text-white disabled:opacity-40', mine ? 'bg-success-solid' : 'bg-primary')}
      >
        {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />}
      </button>
      <div className="flex-1">
        <div
          className="h-1.5 cursor-pointer rounded-full bg-foreground/15"
          onClick={(e) => {
            const a = audio.current;
            if (!a || !a.duration) return;
            const r = e.currentTarget.getBoundingClientRect();
            a.currentTime = ((e.clientX - r.left) / r.width) * a.duration;
          }}
        >
          <div className="h-full rounded-full bg-primary" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="ltr-nums text-[11px] text-chat-meta">{fmtClock(playing || current ? current : duration ?? 0)}</span>
      </div>
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => { setPlaying(false); setProgress(0); setCurrent(0); }}
          onTimeUpdate={(e) => {
            const a = e.currentTarget;
            setCurrent(a.currentTime);
            const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : duration || 1;
            setProgress(Math.min(1, a.currentTime / total));
          }}
        />
      )}
    </div>
  );
}

// ───────────── الفقاعة ─────────────

type BubbleProps = {
  m: ChatMessage;
  mine: boolean;
  mediaUrl?: string;
  replied?: ChatMessage;
  repliedName?: string;
  senderName: string;
  onReply: (m: ChatMessage) => void;
  onJump: (id: string) => void;
  onRetry: (m: ChatMessage) => void;
  onImage: (url: string) => void;
};

export function preview(m: Pick<Message, 'type' | 'body'>, t: (k: string) => string): string {
  if (m.type === 'image') return `📷 ${t('chat.image')}`;
  if (m.type === 'voice') return `🎤 ${t('chat.voice')}`;
  return (m.body ?? '').slice(0, 100);
}

export function MessageBubble({ m, mine, mediaUrl, replied, repliedName, onReply, onJump, onRetry, onImage }: BubbleProps) {
  const { t, i18n } = useTranslation();
  const rtl = i18n.dir() === 'rtl';
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const longPress = useRef<number | undefined>(undefined);

  const canReply = !m.local;

  // سحب الفقاعة جانباً أو ضغط مطوّل ← "رد"
  const onPointerDown = (e: RPointerEvent) => {
    if (!canReply || e.pointerType === 'mouse') return;
    start.current = { x: e.clientX, y: e.clientY };
    longPress.current = window.setTimeout(() => { onReply(m); start.current = null; navigator.vibrate?.(15); }, 500);
  };
  const onPointerMove = (e: RPointerEvent) => {
    if (!start.current) return;
    const rawX = e.clientX - start.current.x;
    const rawY = e.clientY - start.current.y;
    if (Math.abs(rawX) > 8 || Math.abs(rawY) > 8) window.clearTimeout(longPress.current);
    if (Math.abs(rawY) > Math.abs(rawX)) return;
    // الاتجاه نحو منتصف الشاشة: يمين في LTR للطرف الآخر... نسمح بالاتجاه "للأمام" حسب اللغة
    const forward = rtl ? -rawX : rawX;
    setDx(Math.max(0, Math.min(forward, 80)));
  };
  const end = () => {
    window.clearTimeout(longPress.current);
    if (start.current && dx > 55) onReply(m);
    start.current = null;
    setDx(0);
  };

  return (
    <div className={cx('group flex items-center gap-1', mine ? 'justify-end' : 'justify-start')}>
      {mine && canReply && (
        <button onClick={() => onReply(m)} className="hidden rounded-full p-1 text-muted hover:bg-surface-2 sm:group-hover:block" aria-label={t('chat.reply')}><ReplyIcon className="size-4" /></button>
      )}
      <div
        className={cx(
          'relative max-w-[82%] touch-pan-y select-text rounded-2xl px-3 py-2 shadow-[0_1px_1px_rgb(0_0_0/0.08)]',
          mine ? 'rounded-se-sm bg-chat-mine' : 'rounded-ss-sm bg-chat-theirs',
          m.local?.status === 'failed' && 'ring-1 ring-danger/40',
        )}
        style={{ transform: dx ? `translateX(${rtl ? -dx : dx}px)` : undefined, transition: dx ? 'none' : 'transform 150ms' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onContextMenu={(e) => { if (canReply) { e.preventDefault(); onReply(m); } }}
      >
        {replied && (
          <button
            type="button"
            onClick={() => onJump(replied.id)}
            className="mb-1 block w-full rounded-lg border-s-4 border-primary bg-foreground/5 px-2 py-1 text-start text-xs"
          >
            <span className="block font-semibold text-link">{repliedName}</span>
            <span className="block truncate text-foreground-2">{preview(replied, t)}</span>
          </button>
        )}

        {m.type === 'text' && <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">{m.body}</p>}

        {m.type === 'image' && (
          mediaUrl ? (
            <button type="button" onClick={() => onImage(mediaUrl)} className="block overflow-hidden rounded-lg">
              <img src={mediaUrl} alt={t('chat.image')} className="max-h-72 w-auto max-w-full object-cover" loading="lazy" />
            </button>
          ) : <div className="flex h-40 w-48 items-center justify-center rounded-lg bg-surface-2"><Spinner /></div>
        )}

        {m.type === 'voice' && <VoicePlayer src={mediaUrl} duration={m.duration_sec} mine={mine} />}

        <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-chat-meta">
          <span className="ltr-nums">{fmtTime(m.created_at, i18n.language)}</span>
          {mine && (
            m.local?.status === 'sending' ? <ClockIcon className="size-3.5" aria-label={t('chat.sending')} />
              : m.local?.status === 'failed' ? <span className="text-danger">!</span>
              : <span className={m.read_at ? 'text-verified' : ''}>{m.read_at ? '✓✓' : '✓'}</span>
          )}
        </div>
        {m.local?.status === 'failed' && (
          <button type="button" onClick={() => onRetry(m)} className="mt-1 w-full rounded-lg bg-danger-soft py-1 text-xs font-semibold text-danger">
            {t('chat.failed')} · {t('chat.retry')}
          </button>
        )}
      </div>
      {!mine && canReply && (
        <button onClick={() => onReply(m)} className="hidden rounded-full p-1 text-muted hover:bg-surface-2 sm:group-hover:block" aria-label={t('chat.reply')}><ReplyIcon className="size-4" /></button>
      )}
    </div>
  );
}

// ───────────── شريط الكتابة ─────────────

type ComposerProps = {
  replyTo: ChatMessage | null;
  replyName: string;
  onCancelReply: () => void;
  onSendText: (text: string) => void;
  onSendImage: (blob: Blob, type: string, ext: string) => void;
  onSendVoice: (rec: Recording) => void;
  onTyping: () => void;
};

export function Composer({ replyTo, replyName, onCancelReply, onSendText, onSendImage, onSendVoice, onTyping }: ComposerProps) {
  const { t, i18n } = useTranslation();
  const errorText = useErrorText();
  const [text, setText] = useState('');
  const [attachOpen, setAttachOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [cancelZone, setCancelZone] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const recorder = useRef<VoiceRecorder | null>(null);
  const startX = useRef(0);
  const pressed = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const area = useRef<HTMLTextAreaElement>(null);
  const rtl = i18n.dir() === 'rtl';

  useEffect(() => () => { window.clearInterval(timer.current); recorder.current?.cancel(); }, []);
  useEffect(() => { if (replyTo) area.current?.focus(); }, [replyTo]);

  // ارتفاع تلقائي (حتى 5 أسطر تقريباً)
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text]);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const sendText = () => {
    const v = text.trim();
    if (!v) return;
    onSendText(v);
    setText('');
  };

  const pick = async (source: 'camera' | 'gallery') => {
    setAttachOpen(false);
    const [file] = await pickImages(source);
    if (!file) return;
    const img = await compressImage(file);
    if (img.blob.size > 10 * 1024 * 1024) return flash(errorText('IMAGE_TOO_LARGE'));
    onSendImage(img.blob, img.type, img.ext);
  };

  const stopRecording = async (send: boolean) => {
    window.clearInterval(timer.current);
    const rec = recorder.current;
    recorder.current = null;
    setRecording(false);
    setCancelZone(false);
    if (!rec) return;
    if (!send) return rec.cancel();
    const result = await rec.stop();
    if (!result) return;
    if (result.blob.size > MAX_VOICE_BYTES) return flash(errorText('VOICE_TOO_LARGE'));
    onSendVoice(result);
  };

  // اضغط مطوّلاً للتسجيل، اترك للإرسال، واسحب للإلغاء. الحد الأقصى دقيقتان.
  const micDown = async (e: RPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    startX.current = e.clientX;
    pressed.current = true;
    const rec = new VoiceRecorder();
    try {
      await rec.start();
    } catch (err) {
      pressed.current = false;
      return flash(errorText(err instanceof RecorderError ? err.code : 'MIC_UNAVAILABLE'));
    }
    // ضغطة سريعة (تُرك الزر قبل بدء التسجيل): لا نسجّل، ونذكّر بالضغط المطوّل
    if (!pressed.current) {
      await rec.cancel();
      return flash(t('chat.holdToRecord'));
    }
    recorder.current = rec;
    setRecording(true);
    setElapsed(0);
    timer.current = window.setInterval(() => {
      const s = rec.elapsedSeconds;
      setElapsed(s);
      if (s >= MAX_VOICE_SECONDS) stopRecording(true);
    }, 200);
  };
  const micMove = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!recorder.current) return;
    const towardStart = rtl ? e.clientX - startX.current : startX.current - e.clientX;
    setCancelZone(towardStart > 80);
  };
  const micUp = () => {
    pressed.current = false;
    if (!recorder.current) return;
    // ضغطة أقل من نصف ثانية: نلغي
    stopRecording(!cancelZone && recorder.current.elapsedSeconds >= 0.5);
  };

  return (
    <div className="border-t border-border bg-chat-bar px-2 pt-2" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
      {notice && <div className="mb-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{notice}</div>}
      {replyTo && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border-s-4 border-primary bg-surface px-3 py-1.5">
          <div className="min-w-0 flex-1 text-xs">
            <div className="font-semibold text-link">{t('chat.replyTo', { name: replyName })}</div>
            <div className="truncate text-foreground-2">{preview(replyTo, t)}</div>
          </div>
          <button onClick={onCancelReply} className="rounded-full p-1 text-muted hover:bg-surface-2" aria-label={t('common.close')}><CloseIcon className="size-4" /></button>
        </div>
      )}
      {attachOpen && !recording && (
        <div className="mb-2 grid grid-cols-2 gap-2">
          <button onClick={() => pick('gallery')} className="flex items-center justify-center gap-2 rounded-xl bg-surface py-3 text-sm font-medium shadow-sm"><ClipIcon className="size-5 text-link" />{t('chat.gallery')}</button>
          <button onClick={() => pick('camera')} className="flex items-center justify-center gap-2 rounded-xl bg-surface py-3 text-sm font-medium shadow-sm"><CameraIcon className="size-5 text-link" />{t('chat.camera')}</button>
        </div>
      )}
      <div className="flex items-end gap-2">
        {recording ? (
          <div className={cx('flex min-h-11 flex-1 items-center gap-3 rounded-3xl px-4 text-sm', cancelZone ? 'bg-danger-soft text-danger' : 'bg-surface text-foreground-2')}>
            <span className="size-2.5 animate-pulse rounded-full bg-red-600" />
            <span className="ltr-nums font-mono">{fmtClock(elapsed)}</span>
            <span className="flex-1 text-center text-xs text-muted">{cancelZone ? t('chat.releaseToCancel') : `${rtl ? '→' : '←'} ${t('chat.slideToCancel')}`}</span>
          </div>
        ) : (
          <>
            <button onClick={() => setAttachOpen((v) => !v)} className="mb-1 rounded-full p-2 text-foreground-2 hover:bg-surface-2" aria-label={t('chat.gallery')}><ClipIcon className="size-6" /></button>
            <textarea
              ref={area}
              value={text}
              rows={1}
              onChange={(e) => { setText(e.target.value); onTyping(); }}
              onKeyDown={(e) => {
                // Enter يرسل على الكمبيوتر، و Shift+Enter سطر جديد. على الهاتف Enter سطر جديد.
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); sendText(); }
              }}
              placeholder={t('chat.placeholder')}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-3xl border-0 bg-surface px-4 py-2.5 text-base ring-1 ring-border/70 focus:ring-2 focus:ring-primary focus:outline-none"
            />
          </>
        )}
        {text.trim() && !recording ? (
          <button onClick={sendText} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-white" aria-label={t('common.send')}>
            <SendIcon className="size-5 rtl:rotate-180" />
          </button>
        ) : (
          <button
            onPointerDown={micDown}
            onPointerMove={micMove}
            onPointerUp={micUp}
            onPointerCancel={() => stopRecording(false)}
            onContextMenu={(e) => e.preventDefault()}
            className={cx('flex size-11 shrink-0 touch-none select-none items-center justify-center rounded-full text-white transition-transform', recording ? 'scale-125 bg-red-600' : 'bg-primary')}
            aria-label={t('chat.holdToRecord')}
            title={t('chat.holdToRecord')}
          >
            <MicIcon className="size-5" />
          </button>
        )}
      </div>
    </div>
  );
}
