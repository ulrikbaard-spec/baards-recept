import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ALLOWED_MEMBERS, FAMILY_NAME } from '@/config/family';
import { BrandMark } from '@/components/BrandMark';
import { useAuth } from '@/hooks/useAuth';
import { ArrowLeft, Mail } from 'lucide-react';

export function LoginPage() {
  const {
    member,
    loading,
    isLiveSupabase,
    authError,
    clearError,
    signInWithEmail,
    signInWithGoogle,
    signInLocalDemo,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [magicLinkSentTo, setMagicLinkSentTo] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--muted)]">
        Laddar Baards recept...
      </div>
    );
  }

  if (member) {
    return <Navigate to="/" replace />;
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await signInWithEmail(email);
    setSubmitting(false);
    if (res.ok && res.magicLinkSent) {
      setMagicLinkSentTo(email.trim().toLowerCase());
    }
  };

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

      <div className="my-8 space-y-5">
        {magicLinkSentTo ? (
          <div className="animate-br-rise linne-shadow rounded-[22px] bg-[var(--surface)] p-6">
            <div className="font-serif-editorial text-[24px] font-medium text-[var(--ink)]">
              Kolla din inkorg
            </div>
            <p className="mt-2 text-[16px] leading-relaxed text-[var(--muted)]">
              Vi har skickat en inloggningslänk till{' '}
              <strong className="text-[var(--ink)]">{magicLinkSentTo}</strong>. Öppna länken för
              att komma in i receptsamlingen.
            </p>
            <button
              type="button"
              onClick={() => {
                setMagicLinkSentTo(null);
                clearError();
              }}
              className="mt-5 inline-flex h-11 items-center gap-1.5 text-[15px] font-semibold text-[var(--acc-text)]"
            >
              <ArrowLeft size={17} />
              Prova en annan e-postadress
            </button>
          </div>
        ) : (
          <form onSubmit={handleEmailSubmit} className="space-y-3">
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
              className="h-[54px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[17px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />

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
              <Mail size={19} />
              {submitting ? 'Kontrollerar...' : 'Logga in med e-post'}
            </button>

            {isLiveSupabase && (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full border border-[var(--line2)] bg-[var(--surface)] text-[16px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[14px] font-bold text-[#4285F4] shadow-[0_0_0_1px_#E0E0E0]">
                  G
                </span>
                Fortsätt med Google
              </button>
            )}
          </form>
        )}

        {!isLiveSupabase && !magicLinkSentTo && (
          <div className="linne-shadow rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-bold text-[var(--ink)]">
                Snabbval i lokalt läge
              </span>
              <span className="rounded-full bg-[var(--herb-soft)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--herb-text)]">
                Steg 1
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[var(--muted)]">
              Välj en familjemedlem för att testa appen direkt utan databasnycklar:
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {ALLOWED_MEMBERS.map((m) => (
                <button
                  key={m.email}
                  type="button"
                  onClick={() => signInLocalDemo(m.email)}
                  className="flex items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-2.5 text-left transition-colors hover:border-[var(--line2)] hover:bg-[var(--surface2)]"
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-[#2A211B]"
                    style={{ backgroundColor: m.avatarBg }}
                  >
                    {m.initial}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-[var(--ink)]">
                      {m.name}
                    </span>
                    <span className="block truncate text-[12px] text-[var(--muted)]">
                      {m.email}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <p className="text-center text-[13px] text-[var(--muted)]">
        Endast för ulrik@baard.se, maria@baard.se, oscar@baard.se och wilma@baard.se
      </p>
    </div>
  );
}
