// وصول موحّد لقاعدة البيانات: كل خطأ يصبح AppError برمز واضح (مثل OFFER_NOT_OPEN)
import { supabase } from './supabase';

export class AppError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

const CODE_RE = /^[A-Z][A-Z_]+$/;

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const err = e as { message?: string; code?: string } | undefined;
  const msg = err?.message ?? '';
  if (CODE_RE.test(msg)) return new AppError(msg);
  if (err?.code === '23505' || /duplicate key/i.test(msg)) return new AppError('DUPLICATE');
  if (/fetch|network|Load failed/i.test(msg) || (typeof navigator !== 'undefined' && !navigator.onLine)) return new AppError('NETWORK');
  if (/row-level security|permission denied/i.test(msg)) return new AppError('NOT_ALLOWED');
  console.error(e);
  return new AppError('UNKNOWN');
}

/** يرجع data أو يرمي AppError */
export function must<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw toAppError(res.error);
  return res.data as T;
}

export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  return must<T>(await supabase.rpc(fn, args));
}

/** روابط موقّعة لصور وأصوات المحادثة (ساعة) */
export async function signedUrls(bucket: string, paths: string[], expiresIn = 3600): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, expiresIn);
  if (error) throw toAppError(error);
  const out: Record<string, string> = {};
  for (const item of data ?? []) if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
  return out;
}

/** رفع ملف بدون استبدال (لا UPDATE ولا DELETE في التخزين) */
export async function uploadFile(bucket: string, path: string, file: Blob, contentType: string): Promise<void> {
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType, upsert: false, cacheControl: '31536000' });
  if (error && !/already exists|Duplicate/i.test(error.message)) throw toAppError(error);
}
