import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, LogOut } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { useAuth } from '@/hooks/useAuth';

export function ForcePasswordChangeScreen() {
  const { member, updatePassword, signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('Välj ett lösenord med minst 6 tecken.');
      return;
    }
    if (password === 'pom' || password === 'pom-baards-recept') {
      setError('Välj ett eget personligt lösenord (inte det gamla familjelösenordet).');
      return;
    }
    if (password !== confirmPassword) {
      setError('Lösenorden stämmer inte överens.');
      return;
    }

    setSubmitting(true);
    const res = await updatePassword(password);
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Kunde inte spara ditt nya lösenord.');
    }
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-10">
      <BrandMark size="lg" showWordmark />

      <h1 className="font-serif-editorial mt-7 text-[32px] leading-[1.12] font-medium text-[var(--ink)]">
        Välj ditt personliga lösenord
      </h1>
      <p className="mt-2.5 text-[16px] leading-relaxed text-[var(--muted)]">
        Hej <strong className="text-[var(--ink)]">{member?.name}</strong>! Vi går nu över
        från det delade lösenordet till personliga lösenord. När du sparat slutar{' '}
        <code>pom</code> fungera för just ditt konto.
      </p>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="new-personal-password"
            className="block text-[14px] font-semibold text-[var(--ink)]"
          >
            Nytt lösenord (minst 6 tecken)
          </label>
          <div className="relative">
            <input
              id="new-personal-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Skriv ditt nya lösenord"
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

        <div className="space-y-1.5">
          <label
            htmlFor="confirm-personal-password"
            className="block text-[14px] font-semibold text-[var(--ink)]"
          >
            Bekräfta lösenord
          </label>
          <input
            id="confirm-personal-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Upprepa lösenordet"
            className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[17px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[17px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          <KeyRound size={18} />
          {submitting ? 'Sparar...' : 'Spara nytt lösenord'}
        </button>

        <button
          type="button"
          onClick={() => void signOut()}
          className="flex h-11 w-full items-center justify-center gap-1.5 text-[14px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <LogOut size={15} />
          Logga ut
        </button>
      </form>
    </div>
  );
}
