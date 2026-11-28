# حوّلي: موقع المستخدمين

تنفيذ [02-user-site.md](docs/02-user-site.md). React + Vite + TypeScript + Tailwind + PWA، بثلاث لغات (العربية افتراضية RTL).
قاعدة البيانات والدوال في مستودع موقع اللجنة (`supabase/`).

## التشغيل محلياً

```bash
cp .env.example .env.local     # ضع VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY (و VITE_VAPID_PUBLIC_KEY موجود)
npm install
npm run dev                    # http://localhost:5173
```

## النشر على Netlify

1. ارفع المجلد إلى مستودع GitHub خاص به، ثم Netlify → Import from Git (الإعدادات في `netlify.toml`).
2. Environment variables: `VITE_SUPABASE_URL`، `VITE_SUPABASE_ANON_KEY`، `VITE_VAPID_PUBLIC_KEY`.
3. الإشعارات تحتاج HTTPS (Netlify يوفره). على iPhone تعمل بعد "إضافة إلى الشاشة الرئيسية" فقط (iOS 16.4+).

## البنية

```
src/
├── sw.ts                    Service Worker: تخزين الموقع + استقبال Web Push
├── services/                camera.ts، recorder.ts، push.ts (تُستبدل لاحقاً بإضافات Capacitor)
├── lib/canTrade.ts          المكان الوحيد لقرار "هل يستطيع التداول؟" (الاشتراك لاحقاً)
├── auth/AuthProvider.tsx    الدخول باسم المستخدم (بريد داخلي A2)
├── hooks/AppData.tsx        اشتراك Realtime واحد + شارات الشريط السفلي + حالة الاتصال
├── components/              ui، AppShell، offers، TradeCard، chat
└── pages/                   الرئيسية، البيع والشراء، المحادثة، الملف الشخصي، التوثيق
scripts/make-icons.mjs       يولّد أيقونات PWA (npm run icons)
```

## ملاحظات

- **الصوت**: نسجّل بصيغة `audio/mp4` (AAC) عندما يدعمها المتصفح لأنها تعمل في Safari و Chrome، وإلا `audio/webm`.
- **الصور**: تُضغط في المتصفح قبل الرفع (1600px، جودة 0.8). صور الجواز بجودة أعلى (2400px، 0.9) حتى تُقرأ البيانات.
- **انقطاع الإنترنت**: الرسالة تبقى ⏳ ثم تظهر "لم تُرسل · إعادة المحاولة"، وتُعاد تلقائياً عند عودة الاتصال. معرّف الرسالة يُنشأ في الواجهة، فلا تتكرر.
- **"يكتب الآن"**: قناة Realtime خاصة `trade:{id}` لا يدخلها إلا طرفا الصفقة.
- **Capacitor لاحقاً**: لا `window.open` لصفحات خارجية، و`safe-area-inset` محترم، والخدمات في `src/services/`.
