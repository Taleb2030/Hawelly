// الميكروفون (02 §9): ملف خدمة منفصل حتى يُستبدل لاحقاً بإضافة Capacitor بدون تغيير الشاشات.
//
// ⚠️ Safari على iPhone يسجّل audio/mp4 و Chrome عادةً audio/webm.
// نفضّل audio/mp4 (AAC) عندما يدعمه المتصفح، لأنه يعمل في كل المتصفحات (02 §6.2).

const CANDIDATES = [
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
];

export const MAX_VOICE_SECONDS = 120;
export const MAX_VOICE_BYTES = 5 * 1024 * 1024;

export type Recording = { blob: Blob; type: string; ext: string; durationSec: number };

export class RecorderError extends Error {
  constructor(public code: 'MIC_DENIED' | 'MIC_UNAVAILABLE' | 'RECORDER_UNSUPPORTED') {
    super(code);
  }
}

export function recorderSupported(): boolean {
  return typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia;
}

function pickMime(): string {
  for (const m of CANDIDATES) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

/** نوع الملف بدون codecs (التخزين يقبل الأنواع الأساسية فقط) */
function baseType(mime: string): { type: string; ext: string } {
  const type = (mime.split(';')[0] || 'audio/webm').trim();
  const ext = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : type === 'audio/mpeg' ? 'mp3' : 'webm';
  return { type, ext };
}

export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private stopResolve: ((r: Recording | null) => void) | null = null;
  private cancelled = false;

  async start(): Promise<void> {
    if (!recorderSupported()) throw new RecorderError('RECORDER_UNSUPPORTED');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      const name = (e as DOMException)?.name;
      throw new RecorderError(name === 'NotAllowedError' || name === 'SecurityError' ? 'MIC_DENIED' : 'MIC_UNAVAILABLE');
    }
    const mime = pickMime();
    this.recorder = new MediaRecorder(this.stream, mime ? { mimeType: mime, audioBitsPerSecond: 48_000 } : undefined);
    this.chunks = [];
    this.cancelled = false;
    this.recorder.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.recorder.onstop = () => {
      const durationSec = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
      const { type, ext } = baseType(this.recorder?.mimeType || mime);
      this.releaseStream();
      const result = this.cancelled || this.chunks.length === 0 ? null : { blob: new Blob(this.chunks, { type }), type, ext, durationSec: Math.min(durationSec, MAX_VOICE_SECONDS) };
      this.stopResolve?.(result);
      this.stopResolve = null;
    };
    this.startedAt = Date.now();
    this.recorder.start(250);
  }

  get elapsedSeconds(): number {
    return this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0;
  }

  /** يوقف ويرجع التسجيل (أو null إذا كان فارغاً) */
  stop(): Promise<Recording | null> {
    return new Promise((resolve) => {
      if (!this.recorder || this.recorder.state === 'inactive') {
        this.releaseStream();
        resolve(null);
        return;
      }
      this.stopResolve = resolve;
      this.recorder.stop();
    });
  }

  /** إلغاء بدون إرسال (السحب للإلغاء) */
  async cancel(): Promise<void> {
    this.cancelled = true;
    await this.stop();
  }

  private releaseStream() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
