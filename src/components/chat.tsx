// مكوّنات المحادثة (02 §6.2): الفقاعة، مشغّل الصوت، شريط الكتابة.
// لا يوجد خيار حذف أو تعديل إطلاقاً.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fmtClock, fmtTime } from '../lib/format';
import type { Message } from '../lib/types';
import { compressImage, pickImages } from '../services/camera';
import { MAX_VOICE_BYTES, MAX_VOICE_SECONDS, RecorderError, VoiceRecorder, type Recording } from '../services/recorder';
import { CameraIcon, CheckCheckIcon, CheckIcon, ClipIcon, ClockIcon, CloseIcon, MicIcon, PauseIcon, PlayIcon, ReplyIcon, SendIcon } from './icons';
import { Spinner, cx, useErrorText } from './ui';
import { textDir } from '../lib/textDir';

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
  /** أول رسالة في مجموعة متتالية من نفس الشخص (تأخذ الزاوية المدببة) */
  first?: boolean;
};

export function preview(m: Pick<Message, 'type' | 'body'>, t: (k: string) => string): string {
  if (m.type === 'image') return `📷 ${t('chat.image')}`;
  if (m.type === 'voice') return `🎤 ${t('chat.voice')}`;
  return (m.body ?? '').slice(0, 100);
}

export function MessageBubble({ m, mine, first = true, mediaUrl, replied, repliedName, onReply, onJump, onRetry, onImage }: BubbleProps) {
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
          'relative max-w-[82%] touch-pan-y select-text rounded-[1.15rem] px-3 pt-2 pb-1.5 shadow-[0_1px_2px_rgb(15_36_33/0.10)]',
          mine ? 'bg-chat-mine' : 'bg-chat-theirs',
          first && (mine ? 'rounded-se-md' : 'rounded-ss-md'),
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
            className="mb-1.5 block w-full rounded-xl border-s-[3px] border-primary bg-foreground/[0.06] px-2.5 py-1.5 text-start text-xs"
          >
            <span className="block font-semibold text-link">{repliedName}</span>
            <span dir={textDir(replied.body)} className="block truncate text-start text-foreground-2">{preview(replied, t)}</span>
          </button>
        )}

        {m.type === 'text' && <p dir={textDir(m.body)} className="whitespace-pre-wrap break-words text-start text-[15.5px] leading-relaxed text-foreground">{m.body}</p>}

        {m.type === 'image' && (
          mediaUrl ? (
            <button type="button" onClick={() => onImage(mediaUrl)} className="-mx-1.5 -mt-0.5 block overflow-hidden rounded-[0.9rem]">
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
              : m.read_at ? <CheckCheckIcon className="h-3.5 w-4 text-verified" aria-label="✓✓" /> : <CheckIcon className="size-3.5" aria-label="✓" />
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

  const roundBtn = 'flex size-12 shrink-0 items-center justify-center rounded-full text-white shadow-md shadow-primary/30 transition-transform active:scale-95';

  return (
    <div className="bg-chat-bar/95 px-2.5 pt-2 backdrop-blur-xl" style={{ paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))' }}>
      {notice && <div className="mb-2 rounded-2xl bg-danger-soft px-3 py-2 text-sm text-danger">{notice}</div>}
      {replyTo && (
        <div className="mb-2 flex items-center gap-2 rounded-2xl border-s-[3px] border-primary bg-surface px-3 py-2 shadow-sm ring-1 ring-border/60">
          <ReplyIcon className="size-4 shrink-0 text-link" />
          <div className="min-w-0 flex-1 text-xs">
            <div className="font-semibold text-link">{t('chat.replyTo', { name: replyName })}</div>
            <div dir={textDir(replyTo.body)} className="truncate text-start text-foreground-2">{preview(replyTo, t)}</div>
          </div>
          <button onClick={onCancelReply} className="flex size-8 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-foreground" aria-label={t('common.close')}><CloseIcon className="size-4" /></button>
        </div>
      )}
      {attachOpen && !recording && (
        <div className="mb-2 grid grid-cols-2 gap-2">
          <button onClick={() => pick('gallery')} className="flex items-center justify-center gap-2 rounded-2xl bg-surface py-3 text-sm font-semibold shadow-sm ring-1 ring-border/60 active:scale-[0.98]"><ClipIcon className="size-5 text-link" />{t('chat.gallery')}</button>
          <button onClick={() => pick('camera')} className="flex items-center justify-center gap-2 rounded-2xl bg-surface py-3 text-sm font-semibold shadow-sm ring-1 ring-border/60 active:scale-[0.98]"><CameraIcon className="size-5 text-link" />{t('chat.camera')}</button>
        </div>
      )}
      <div className="flex items-end gap-2">
        {recording ? (
          <div className={cx('flex min-h-12 flex-1 items-center gap-3 rounded-[1.6rem] px-4 text-sm shadow-sm ring-1', cancelZone ? 'bg-danger-soft text-danger ring-danger/30' : 'bg-surface text-foreground-2 ring-border/70')}>
            <span className="size-2.5 animate-pulse rounded-full bg-red-600" />
            <span className="ltr-nums font-mono font-semibold">{fmtClock(elapsed)}</span>
            <span className="flex-1 text-center text-xs text-muted">{cancelZone ? t('chat.releaseToCancel') : `${rtl ? '→' : '←'} ${t('chat.slideToCancel')}`}</span>
          </div>
        ) : (
          <div className="flex min-h-12 flex-1 items-end rounded-[1.6rem] bg-surface shadow-sm ring-1 ring-border/70 transition-shadow focus-within:ring-2 focus-within:ring-primary">
            <button onClick={() => setAttachOpen((v) => !v)} className={cx('m-1 flex size-10 shrink-0 items-center justify-center rounded-full transition-colors', attachOpen ? 'bg-primary-soft text-link' : 'text-muted hover:text-foreground')} aria-label={t('chat.gallery')} aria-expanded={attachOpen}>
              <ClipIcon className="size-[22px]" />
            </button>
            <textarea
              ref={area}
              value={text}
              rows={1}
              dir={textDir(text)}
              onChange={(e) => { setText(e.target.value); onTyping(); }}
              onKeyDown={(e) => {
                // Enter يرسل على الكمبيوتر، و Shift+Enter سطر جديد. على الهاتف Enter سطر جديد.
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); sendText(); }
              }}
              placeholder={t('chat.placeholder')}
              className="max-h-32 min-h-12 flex-1 resize-none border-0 bg-transparent px-1 py-3 text-start text-base text-foreground placeholder:text-muted focus:outline-none"
            />
            {!text.trim() && (
              <button onClick={() => pick('camera')} className="m-1 flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:text-foreground" aria-label={t('chat.camera')}>
                <CameraIcon className="size-[22px]" />
              </button>
            )}
          </div>
        )}
        {text.trim() && !recording ? (
          <button onClick={sendText} className={cx(roundBtn, 'bg-gradient-to-br from-primary to-primary-hover')} aria-label={t('common.send')}>
            <SendIcon className="size-5 rtl:rotate-180" />
          </button>
        ) : (
          <button
            onPointerDown={micDown}
            onPointerMove={micMove}
            onPointerUp={micUp}
            onPointerCancel={() => stopRecording(false)}
            onContextMenu={(e) => e.preventDefault()}
            className={cx(roundBtn, 'touch-none select-none', recording ? 'scale-125 bg-red-600 shadow-red-600/40' : 'bg-gradient-to-br from-primary to-primary-hover')}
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
