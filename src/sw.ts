/// <reference lib="webworker" />
// Service Worker: تخزين الموقع للعمل كتطبيق + استقبال الإشعارات (02 §8)
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
if (import.meta.env.PROD) {
  registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));
}

type PushPayload = { title?: string; body?: string; url?: string; tag?: string };

/** Safari (macOS و iPhone) قد يلغي الاشتراك إذا وصل إشعار بدون عرضه، فنعرضه دائماً هناك */
function isApple(): boolean {
  const ua = self.navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Safari/.test(ua) && !/Chrome|Chromium|Android|Edg/.test(ua));
}

self.addEventListener('push', (event) => {
  let data: PushPayload = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  const url = data.url || '/';

  event.waitUntil((async () => {
    // لا إشعار رسالة إذا كانت المحادثة نفسها مفتوحة وظاهرة (02 §8)
    if (data.tag?.startsWith('chat:') && !isApple()) {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const viewing = windows.some((c) => c.visibilityState === 'visible' && new URL(c.url).pathname === url);
      if (viewing) return;
    }
    await self.registration.showNotification(data.title || 'ريم-أكس', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-72.png',
      tag: data.tag,
      data: { url },
    });
  })());
});

// الضغط على الإشعار يفتح الصفحة المناسبة، أو يركّز نافذة مفتوحة
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data as { url?: string })?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        // التطبيق ينتقل داخلياً بدون إعادة تحميل (انظر main.tsx)
        client.postMessage({ type: 'open-url', url: new URL(url).pathname + new URL(url).search });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
