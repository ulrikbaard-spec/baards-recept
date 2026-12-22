import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { ALLOWED_MEMBERS, FAMILY_NAME, normalizeEmail } from '@/config/family';
import { BrandMark } from '@/components/BrandMark';
import { useAuth } from '@/hooks/useAuth';
import { RETURN_TO_STORAGE_KEY, sanitizeReturnTo } from '@/lib/navigation';

export function LoginPage() {
  const { member, loading, authError, clearError, signInWithEmail } = useAuth();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);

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
        Laddar Baards recept...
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

  const handlePickMember = (memberEmail: string) => {
    setEmail(memberEmail);
    if (authError) clearError();
    passwordInputRef.current?.focus();
  };

  const selectedEmail = normalizeEmail(email);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-6 py-10">
      <div className="pt-4">
        <BrandMark size="lg" showWordmark />

        <h1 className="font-serif-editorial mt-7 text-[36px] leading-[1.1] font-medium tracking-[-0.015em] text-[var(--ink)]">
          Familjens samlade recept
        </h1>
        <p className="mt-3 text-[17px] leading-relaxed text-[var(--muted)]">
          Spara favoriter, skala portioner och dela inköpslista i realtid. Endast för{' '}
          <span className="font-semibold text-[var(--ink)]">{FAMILY_NAME}</span>.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="my-8 space-y-4">
        <div>
          <div className="mb-2 text-[13px] font-semibold text-[var(--muted)]">
            Välj familjemedlem eller skriv e-post
          </div>
          <div className="grid grid-cols-4 gap-2">
            {ALLOWED_MEMBERS.map((m) => {
              const active = selectedEmail === m.email;
              return (
                <button
                  key={m.email}
                  type="button"
                  onClick={() => handlePickMember(m.email)}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border py-2.5 transition-colors ${
                    active
                      ? 'border-[var(--acc)] bg-[var(--acc-soft)]'
                      : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface2)]'
                  }`}
                >
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-full text-[14px] font-bold text-[#2A211B]"
                    style={{ backgroundColor: m.avatarBg }}
                  >
                    {m.initial}
                  </span>
                  <span className="text-[13px] font-semibold text-[var(--ink)]">{m.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block text-[14px] font-semibold text-[var(--ink)]">
            E-postadress
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="namn@baard.se"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (authError) clearError();
            }}
            className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[17px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="login-password"
            className="block text-[14px] font-semibold text-[var(--ink)]"
          >
            Lösenord
          </label>
          <div className="relative">
            <input
              ref={passwordInputRef}
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Familjens lösenord"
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

      <p className="text-center text-[13px] text-[var(--muted)]">
        Endast för {FAMILY_NAME}
      </p>
    </div>
  );
}
