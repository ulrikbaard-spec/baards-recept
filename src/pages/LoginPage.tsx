import React, { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { APP_NAME } from '@/config/family';
import { BrandMark } from '@/components/BrandMark';
import { useAuth } from '@/hooks/useAuth';
import { RETURN_TO_STORAGE_KEY, sanitizeReturnTo } from '@/lib/navigation';

export function LoginPage() {
  const {
    member,
    loading,
    authError,
    clearError,
    signInWithEmail,
    requestPasswordReset,
  } = useAuth();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const rawQueryReturnTo = searchParams.get('returnTo');
  let storedReturnTo: string | null = null;
  try {
    storedReturnTo = window.sessionStorage.getItem(RETURN_TO_STORAGE_KEY);
  } catch {
    storedReturnTo = null;
  }
  const safeReturnTo = sanitizeReturnTo(rawQueryReturnTo ?? storedReturnTo);

  useEffect(() => {
    if (!member) return;
    try {
      window.sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
    } catch {
      // Ignorera lagringsfel
    }
  }, [member]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--muted)]">
        Laddar {APP_NAME}...
      </div>
    );
  }

  if (member) {
    return <Navigate to={safeReturnTo} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    await signInWithEmail(email, password);
    setSubmitting(false);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    setResetSent(false);
    setSubmitting(true);
    const res = await requestPasswordReset(email);
    setSubmitting(false);
    if (!res.ok) {
      setResetError(res.error || 'Kunde inte skicka återställningslänk.');
      return;
    }
    setResetSent(true);
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-6 py-10">
      <div className="pt-4">
        <BrandMark size="lg" showWordmark />

        <h1 className="font-serif-editorial mt-7 text-[36px] leading-[1.1] font-medium tracking-[-0.015em] text-[var(--ink)]">
          {forgotMode ? 'Glömt lösenord' : 'Samlade recept & inköpslista'}
        </h1>
        <p className="mt-3 text-[17px] leading-relaxed text-[var(--muted)]">
          {forgotMode
            ? 'Ange din e-postadress så skickar vi en länk där du kan välja ett nytt lösenord.'
            : 'Spara favoriter, skala portioner, planera veckan och dela inköpslista i realtid.'}
        </p>
      </div>

      {forgotMode ? (
        <form onSubmit={(e) => void handleForgotSubmit(e)} className="my-8 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="reset-email"
              className="block text-[14px] font-semibold text-[var(--ink)]"
            >
              E-postadress
            </label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              placeholder="din@epost.se"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setResetError(null);
                setResetSent(false);
              }}
              className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[17px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
          </div>

          {resetError && (
            <div
              role="alert"
              className="rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
            >
              {resetError}
            </div>
          )}

          {resetSent && (
            <div className="rounded-2xl bg-[var(--herb-soft)] px-4 py-3 text-[14px] font-medium text-[var(--herb-text)]">
              Vi har skickat en återställningslänk till din e-post (kontrollera även
              skräpposten).
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[17px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            <Mail size={18} />
            {submitting ? 'Skickar...' : 'Skicka återställningslänk'}
          </button>

          <button
            type="button"
            onClick={() => {
              setForgotMode(false);
              setResetError(null);
              setResetSent(false);
            }}
            className="flex h-11 w-full items-center justify-center gap-1.5 text-[14px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft size={15} />
            Tillbaka till inloggning
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="my-8 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-[14px] font-semibold text-[var(--ink)]"
            >
              E-postadress
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="din@epost.se"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (authError) clearError();
              }}
              className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[17px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="block text-[14px] font-semibold text-[var(--ink)]"
              >
                Lösenord
              </label>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(true);
                  clearError();
                }}
                className="text-[13px] font-semibold text-[var(--acc-text)] hover:underline"
              >
                Glömt lösenord?
              </button>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Ditt lösenord"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (authError) clearError();
                }}
                className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] pr-12 pl-4 text-[17px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Dölj lösenord' : 'Visa lösenord'}
                className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface2)]"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
            >
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[17px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            <Lock size={18} />
            {submitting ? 'Loggar in...' : 'Logga in'}
          </button>
        </form>
      )}

      <p className="text-center text-[13px] text-[var(--muted)]">
        Endast för inbjudna medlemmar · {APP_NAME}
      </p>
    </div>
  );
}
