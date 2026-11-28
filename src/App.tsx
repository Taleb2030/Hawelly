import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { AppShell } from './components/AppShell';
import { Loading, Notice } from './components/ui';
import { AppDataProvider } from './hooks/AppData';
import { missingConfig } from './lib/supabase';
import { BannedPage, ForcedPasswordPage, LoginPage, SignupPage } from './pages/AuthPages';
import { ChatListPage } from './pages/ChatListPage';
import { ChatPage } from './pages/ChatPage';
import { HomePage } from './pages/HomePage';
import { OfferFormPage } from './pages/OfferFormPage';
import { ProfilePage } from './pages/ProfilePage';
import { PublicProfilePage } from './pages/PublicProfilePage';
import { TradePage } from './pages/TradePage';
import { VerifyPage } from './pages/VerifyPage';

/** الضغط على إشعار والتطبيق مفتوح: الـ Service Worker يرسل الرابط، فننتقل بدون إعادة تحميل */
function NotificationNavigator() {
  const navigate = useNavigate();
  useEffect(() => {
    const onOpen = (e: Event) => navigate((e as CustomEvent<string>).detail);
    window.addEventListener('hawwili:open-url', onOpen);
    return () => window.removeEventListener('hawwili:open-url', onOpen);
  }, [navigate]);
  return null;
}

function Gate() {
  const { state } = useAuth();
  if (state.status === 'loading') return <div className="flex min-h-dvh items-center justify-center"><Loading /></div>;

  if (state.status === 'signedOut') {
    return (
      <Routes>
        <Route path="/signup" element={<SignupPage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  // المحظور: شاشة كاملة بدل التطبيق (A13)، فوراً حتى وهو داخل التطبيق
  if (state.profile.status === 'banned') return <BannedPage />;
  if (state.profile.must_change_password) return <ForcedPasswordPage />;

  return (
    <AppDataProvider>
      <NotificationNavigator />
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="trade" element={<TradePage />} />
          <Route path="trade/new" element={<OfferFormPage />} />
          <Route path="trade/edit/:offerId" element={<OfferFormPage />} />
          <Route path="chat" element={<ChatListPage />} />
          <Route path="chat/:tradeId" element={<ChatPage key="chat" />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="profile/verify" element={<VerifyPage />} />
          <Route path="u/:userId" element={<PublicProfilePage />} />
          <Route path="login" element={<Navigate to="/" replace />} />
          <Route path="signup" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AppDataProvider>
  );
}

export function App() {
  const { t } = useTranslation();
  if (missingConfig) return <div className="mx-auto max-w-md p-6"><Notice tone="danger">{t('app.configMissing')}</Notice></div>;
  return (
    <BrowserRouter>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </BrowserRouter>
  );
}
