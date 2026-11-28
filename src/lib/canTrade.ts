// المكان الوحيد في الواجهة الذي يقرر "هل يستطيع المستخدم التداول؟" (00 §7)
// يطابق can_trade(uid) في قاعدة البيانات. لاحقاً: أضف شرط الاشتراك هنا وهناك فقط.
import type { Profile } from './types';

export function canTrade(profile: Pick<Profile, 'status'> | null | undefined): boolean {
  return profile?.status === 'verified';
}
