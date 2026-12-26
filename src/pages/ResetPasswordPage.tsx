import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { useAuth } from '@/hooks/useAuth';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { member, loading, updatePassword } = useAuth();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('Lösenordet måste vara minst 6 tecken.');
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
      setError(res.error || 'Kunde inte uppdatera lösenordet.');
      return;
    }

    setDone(true);
    setTimeout(() => navigate('/', { replace: true }), 1200);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--muted)]">
        Laddar...
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-10">
      <BrandMark size="lg" showWordmark />

      <h1 className="font-serif-editorial mt-7 text-[32px] leading-[1.12] font-medium text-[var(--ink)]">
        Återställ lösenord
      </h1>

      {done ? (
        <div className="mt-4 rounded-2xl bg-[var(--herb-soft)] px-4 py-3 text-[15px] font-medium text-[var(--herb-text)]">
          Lösenordet är uppdaterat! Skickar dig vidare till recepten...
        </div>
      ) : !member ? (
        <div className="mt-4 space-y-4">
          <p className="text-[15px] leading-relaxed text-[var(--muted)]">
            Öppna återställningslänken direkt från ditt mejl för att välja ett nytt
            lösenord, eller begär en ny länk på inloggningssidan.
          </p>
          <Link
            to="/logga-in"
            className="flex h-[50px] w-full items-center justify-center rounded-full border border-[var(--line2)] text-[15px] font-semibold text-[var(--ink)]"
          >
            Till inloggningen
          </Link>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <p className="text-[15px] text-[var(--muted)]">
            Välj ett nytt lösenord för{' '}
            <strong className="text-[var(--ink)]">{member.email}</strong>.
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="reset-password"
              className="block text-[14px] font-semibold text-[var(--ink)]"
            >
              Nytt lösenord (minst 6 tecken)
            </label>
            <div className="relative">
              <input
                id="reset-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] pr-12 pl-4 text-[17px] text-[var(--ink)] outline-none"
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
              htmlFor="reset-password-confirm"
              className="block text-[14px] font-semibold text-[var(--ink)]"
            >
              Bekräfta lösenord
            </label>
            <input
              id="reset-password-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[17px] text-[var(--ink)] outline-none"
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
            className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[17px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
          >
            <KeyRound size={18} />
            {submitting ? 'Sparar...' : 'Spara nytt lösenord'}
          </button>
        </form>
      )}
    </div>
  );
}
