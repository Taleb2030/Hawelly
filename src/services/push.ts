// الإشعارات (02 §8، §9): Web Push الآن، ويُستبدل لاحقاً بـ @capacitor/push-notifications (APNs).
// iPhone: تعمل فقط بعد "إضافة إلى الشاشة الرئيسية" (iOS 16.4+). لا نعرض أي شرح لذلك (قرار 4.6).
import { rpc } from '../lib/api';
import { VAPID_PUBLIC_KEY } from '../lib/supabase';

export type PushState = 'unsupported' | 'default' | 'denied' | 'granted';

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID_PUBLIC_KEY;
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission !== 'granted') return Notification.permission as PushState;
  return (await currentSubscription()) && !isPushOptedOut() ? 'granted' : 'default';
}

async function save(sub: PushSubscription) {
  const json = sub.toJSON();
  await rpc('register_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh,
    p_auth: json.keys?.auth,
    p_user_agent: navigator.userAgent,
  });
}

/**
 * يُستدعى من ضغطة زر فقط (شرط iPhone): يطلب الإذن ثم يشترك ويحفظ الاشتراك.
 * requestPermission أولاً قبل أي await آخر حتى يبقى داخل لمسة المستخدم.
 */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  setOptOut(false);
  if (permission !== 'granted') return permission as PushState;
  await subscribeAndSave();
  return 'granted';
}

async function subscribeAndSave() {
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) }));
  await save(sub);
}

// ───── مفعّلة افتراضياً، ويمكن إيقافها (يُحفظ الاختيار على هذا الجهاز) ─────

const OPT_OUT_KEY = 'hawwili-push-off';
const ASKED_KEY = 'hawwili-push-asked';

function readFlag(key: string): boolean {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
}
function writeFlag(key: string, on: boolean) {
  try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* التخزين غير متاح */ }
}

export const isPushOptedOut = () => readFlag(OPT_OUT_KEY);
function setOptOut(on: boolean) { writeFlag(OPT_OUT_KEY, on); }

/** المستخدم أوقف الإشعارات بنفسه من الملف الشخصي */
export async function turnOffPush(): Promise<void> {
  setOptOut(true);
  await disablePush();
}

/**
 * الإشعارات مفعّلة افتراضياً: إذا لم يُسأل هذا الجهاز من قبل، نطلب الإذن مع أول لمسة
 * في التطبيق (iPhone لا يسمح بطلب الإذن إلا بعد لمسة من المستخدم). مرة واحدة فقط لكل جهاز.
 */
export function askForPushOnFirstTap(): () => void {
  if (!pushSupported() || isPushOptedOut() || readFlag(ASKED_KEY) || Notification.permission !== 'default') return () => undefined;
  const onTap = () => {
    cleanup();
    writeFlag(ASKED_KEY, true);
    enablePush().catch(() => undefined);
  };
  const cleanup = () => document.removeEventListener('pointerup', onTap, true);
  document.addEventListener('pointerup', onTap, true);
  return cleanup;
}

/** بعد الدخول: إذا كان الإذن ممنوحاً ولم يوقفها المستخدم، نشترك ونربط الجهاز بالحساب الحالي */
export async function syncPushSubscription(): Promise<void> {
  try {
    if (!pushSupported() || Notification.permission !== 'granted' || isPushOptedOut()) return;
    await subscribeAndSave();
  } catch {
    /* ليس مهماً */
  }
}

/** عند الخروج: الجهاز لا يستقبل إشعارات هذا الحساب */
export async function disablePush(): Promise<void> {
  try {
    const sub = await currentSubscription();
    if (!sub) return;
    await rpc('unregister_push_subscription', { p_endpoint: sub.endpoint }).catch(() => undefined);
    await sub.unsubscribe();
  } catch {
    /* تجاهل */
  }
}
