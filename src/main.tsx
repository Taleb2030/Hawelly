import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './i18n';
import './index.css';
import { App } from './App';

// Service Worker: يعمل كتطبيق + يستقبل الإشعارات
registerSW({ immediate: true });

// رسالة من الـ Service Worker عند الضغط على إشعار (انظر sw.ts)
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'open-url' && typeof e.data.url === 'string') {
    window.dispatchEvent(new CustomEvent('hawwili:open-url', { detail: e.data.url }));
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
