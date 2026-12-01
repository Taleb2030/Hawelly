// الشاشات قبل الدخول (02 §2) + تغيير كلمة المرور + شاشة الحظر
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';
import { BanIcon } from '../components/icons';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Button, ErrorBox, Field, Input, Notice } from '../components/ui';
import { useAction } from '../hooks/useAsync';
import { AppError, rpc, toAppError } from '../lib/api';
import { useStaggerIn } from '../lib/motion';
import { supabase, USERNAME_RE } from '../lib/supabase';

function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  useStaggerIn(root, true);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-8" style={{ paddingTop: 'max(2rem, env(safe-area-inset-top))' }}>
      <div className="auth-backdrop" aria-hidden />
      <div ref={root} className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <img src="/icons/icon-192.png" alt="" className="size-20 rounded-[1.6rem] shadow-float ring-4 ring-surface/60" />
          <div>
            <div className="text-3xl font-bold tracking-tight text-foreground">{t('app.name')}</div>
            <div className="mt-1 text-sm text-foreground-2">{t('app.tagline')}</div>
          </div>
        </div>
        <div className="rounded-3xl bg-surface/85 shadow-float ring-1 ring-border/60 backdrop-blur-xl">{children}</div>
        <div className="mt-6 flex justify-center"><LanguageSwitcher up /></div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const { busy, error, run } = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setInvalid(false);
    const r = await run(() => signIn(username, password));
    if (r === 'invalid') setInvalid(true);
  };

  return (
    <AuthLayout>
      <form onSubmit={submit} className="space-y-4 p-6">
        <h1 className="text-lg font-semibold">{t('login.title')}</h1>
        <Field label={t('login.username')}>
          {(id) => <Input id={id} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" required />}
        </Field>
        <Field label={t('login.password')}>
          {(id) => <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" required />}
        </Field>
        {invalid && <Notice tone="danger">{t('login.invalid')}</Notice>}
        <ErrorBox error={error} />
        <Button type="submit" variant="primary" className="w-full py-3" loading={busy}>{t('login.submit')}</Button>
        <button type="button" onClick={() => setShowForgot((v) => !v)} className="block w-full text-center text-sm text-muted underline-offset-2 hover:underline">
          {t('login.forgot')}
        </button>
        {showForgot && <Notice>{t('login.forgotText')}</Notice>}
      </form>
      <p className="border-t border-border/60 px-6 py-4 text-center text-sm text-foreground-2">
        {t('login.noAccount')} <Link to="/signup" className="font-semibold text-link">{t('login.createAccount')}</Link>
      </p>
    </AuthLayout>
  );
}

export function SignupPage() {
  const { t } = useTranslation();
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [available, setAvailable] = useState<boolean | null>(null);
  const { busy, error, run } = useAction();

  const validUsername = USERNAME_RE.test(username);

  // فحص اسم المستخدم (متاح قبل الدخول عبر is_username_available)
  useEffect(() => {
    setAvailable(null);
    if (!validUsername) return;
    const timer = window.setTimeout(async () => {
      const { data } = await supabase.rpc('is_username_available', { p_username: username });
      setAvailable(data === true);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [username, validUsername]);

  const nameOk = fullName.trim().length >= 2;
  const canSubmit = nameOk && validUsername && available !== false && password.length >= 8 && password === confirm;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    const ok = await run(async () => {
      await signUp({ fullName, username, password });
      return true;
    });
    if (ok) navigate('/', { replace: true }); // يدخل مباشرة إلى الرئيسية (يتصفح فقط)
  };

  const usernameMsg = username && !validUsername ? t('signup.usernameInvalid') : available === false ? t('signup.usernameTaken') : undefined;

  return (
    <AuthLayout>
      <form onSubmit={submit} className="space-y-4 p-6">
        <h1 className="text-lg font-semibold">{t('signup.title')}</h1>
        <Field label={t('signup.fullName')} hint={<span className="font-medium text-warning">{t('signup.fullNameHint')}</span>}>
          {(id) => <Input id={id} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" maxLength={100} required />}
        </Field>
        <Field
          label={t('signup.username')}
          error={usernameMsg}
          hint={available ? <span className="text-success">{t('signup.usernameAvailable')}</span> : t('signup.usernameHint')}
        >
          {(id) => <Input id={id} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().trim())} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" maxLength={20} required />}
        </Field>
        <Field label={t('signup.password')} error={password && password.length < 8 ? t('signup.tooShort') : undefined}>
          {(id) => <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" dir="ltr" required />}
        </Field>
        <Field label={t('signup.confirm')} error={confirm && confirm !== password ? t('signup.mismatch') : undefined}>
          {(id) => <Input id={id} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" dir="ltr" required />}
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" variant="primary" className="w-full py-3" loading={busy} disabled={!canSubmit}>{t('signup.submit')}</Button>
      </form>
      <p className="border-t border-border/60 px-6 py-4 text-center text-sm text-foreground-2">
        {t('signup.haveAccount')} <Link to="/login" className="font-semibold text-link">{t('signup.login')}</Link>
      </p>
    </AuthLayout>
  );
}

/** نموذج تغيير كلمة المرور: إجباري (كلمة مؤقتة A18) أو من الإعدادات */
export function ChangePasswordForm({ forced, onDone }: { forced?: boolean; onDone?: () => void }) {
  const { t } = useTranslation();
  const { refreshProfile } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const { busy, error, run } = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8 || password !== confirm) return;
    const ok = await run(async () => {
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError) {
        const code = (authError as { code?: string }).code;
        if (code === 'same_password') throw new AppError('SAME_PASSWORD');
        if (code === 'weak_password') throw new AppError('WEAK_PASSWORD');
        throw toAppError(authError);
      }
      await rpc('clear_must_change_password');
      await refreshProfile();
      return true;
    });
    if (ok) onDone?.();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {forced && <Notice tone="warning">{t('changePassword.forcedHint')}</Notice>}
      <Field label={t('changePassword.new')} error={password && password.length < 8 ? t('signup.tooShort') : undefined}>
        {(id) => <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" dir="ltr" required />}
      </Field>
      <Field label={t('changePassword.confirm')} error={confirm && confirm !== password ? t('signup.mismatch') : undefined}>
        {(id) => <Input id={id} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" dir="ltr" required />}
      </Field>
      <ErrorBox error={error} />
      <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={password.length < 8 || password !== confirm}>
        {t('changePassword.submit')}
      </Button>
    </form>
  );
}

export function ForcedPasswordPage() {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  return (
    <AuthLayout>
      <div className="space-y-3 p-6">
        <h1 className="text-lg font-semibold">{t('changePassword.title')}</h1>
        <ChangePasswordForm forced />
        <Button variant="ghost" className="w-full" onClick={signOut}>{t('profile.signOut')}</Button>
      </div>
    </AuthLayout>
  );
}

/** المستخدم المحظور يرى هذه الشاشة فقط (A13) */
export function BannedPage() {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  return (
    <AuthLayout>
      <div className="space-y-4 p-6 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-danger-soft text-danger"><BanIcon className="size-8" /></div>
        <h1 className="text-xl font-bold text-danger">{t('banned.title')}</h1>
        <p className="text-foreground-2">{t('banned.text')}</p>
        <Button variant="ghost" className="w-full" onClick={signOut}>{t('profile.signOut')}</Button>
      </div>
    </AuthLayout>
  );
}
