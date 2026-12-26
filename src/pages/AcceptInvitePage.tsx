import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, MailOpen, UserPlus } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { useAuth } from '@/hooks/useAuth';
import { useHouseholds } from '@/hooks/useHouseholds';
import {
  acceptInvite,
  inspectInvite,
  type InviteInspection,
} from '@/services/invitations';

export function AcceptInvitePage() {
  const { token = '' } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { member, loading: authLoading, signInWithEmail, refreshProfile } = useAuth();
  const { refreshHouseholds } = useHouseholds();

  const [inspection, setInspection] = useState<InviteInspection | null>(null);
  const [inspecting, setInspecting] = useState(true);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinedName, setJoinedName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setInspecting(true);
    void inspectInvite(token).then((res) => {
      if (!active) return;
      setInspection(res);
      if (res.invitedEmail) setEmail(res.invitedEmail);
      setInspecting(false);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const handleAcceptExisting = async () => {
    setError(null);
    setSubmitting(true);
    const res = await acceptInvite({ token });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Kunde inte gå med.');
      return;
    }
    await refreshProfile();
    await refreshHouseholds();
    setJoinedName(res.householdName ?? inspection?.householdName ?? 'kokboken');
  };

  const handleAcceptNew = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!displayName.trim()) {
      setError('Fyll i ditt namn.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Fyll i en giltig e-postadress.');
      return;
    }
    if (password.length < 6) {
      setError('Lösenordet måste vara minst 6 tecken.');
      return;
    }

    setSubmitting(true);
    const res = await acceptInvite({
      token,
      email: email.trim(),
      displayName: displayName.trim(),
      password,
    });

    if (!res.ok) {
      setSubmitting(false);
      setError(res.error || 'Kunde inte skapa konto.');
      return;
    }

    const signInRes = await signInWithEmail(res.email || email.trim(), password);
    setSubmitting(false);

    if (!signInRes.ok) {
      setJoinedName(res.householdName ?? inspection?.householdName ?? 'kokboken');
      return;
    }

    navigate('/', { replace: true });
  };

  if (inspecting || authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-6 text-[var(--muted)]">
        Kontrollerar inbjudan...
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-10">
      <BrandMark size="lg" showWordmark />

      {joinedName ? (
        <div className="mt-8 space-y-4">
          <div className="flex items-center gap-2.5 text-[var(--herb-text)]">
            <CheckCircle2 size={28} />
            <h1 className="font-serif-editorial text-[30px] leading-tight font-medium text-[var(--ink)]">
              Välkommen!
            </h1>
          </div>
          <p className="text-[16px] leading-relaxed text-[var(--muted)]">
            Du är nu medlem i <strong className="text-[var(--ink)]">{joinedName}</strong>.
          </p>
          <button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="flex h-[52px] w-full items-center justify-center rounded-full bg-[var(--acc)] text-[16px] font-semibold text-[var(--acc-ink)]"
          >
            Öppna recepten
          </button>
        </div>
      ) : !inspection?.valid ? (
        <div className="mt-8 space-y-4">
          <h1 className="font-serif-editorial text-[30px] leading-tight font-medium text-[var(--ink)]">
            Ogiltig inbjudan
          </h1>
          <p className="rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[15px] text-[var(--warn-text)]">
            {inspection?.error || 'Den här inbjudningslänken fungerar inte.'}
          </p>
          <Link
            to="/logga-in"
            className="flex h-[50px] w-full items-center justify-center rounded-full border border-[var(--line2)] text-[15px] font-semibold text-[var(--ink)]"
          >
            Gå till inloggningen
          </Link>
        </div>
      ) : member ? (
        <div className="mt-8 space-y-4">
          <div className="flex items-center gap-2 text-[var(--acc-text)]">
            <MailOpen size={22} />
            <span className="text-[13px] font-bold tracking-[0.04em] uppercase">
              Inbjudan
            </span>
          </div>
          <h1 className="font-serif-editorial text-[30px] leading-tight font-medium text-[var(--ink)]">
            Gå med i {inspection.householdName}
          </h1>
          <p className="text-[15px] leading-relaxed text-[var(--muted)]">
            Du är inloggad som <strong className="text-[var(--ink)]">{member.email}</strong>.
            Vill du gå med som{' '}
            <strong className="text-[var(--ink)]">
              {inspection.role === 'owner' ? 'ägare' : 'medlem'}
            </strong>
            ?
          </p>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] text-[var(--warn-text)]"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleAcceptExisting()}
            className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[17px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
          >
            {submitting ? 'Lägger till...' : `Gå med i ${inspection.householdName}`}
          </button>
        </div>
      ) : (
        <div className="mt-8">
          <div className="flex items-center gap-2 text-[var(--acc-text)]">
            <UserPlus size={20} />
            <span className="text-[13px] font-bold tracking-[0.04em] uppercase">
              Inbjudan
            </span>
          </div>
          <h1 className="font-serif-editorial mt-2 text-[30px] leading-tight font-medium text-[var(--ink)]">
            Gå med i {inspection.householdName}
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--muted)]">
            Skapa ditt konto med ett eget lösenord så får du direkt tillgång till era
            gemensamma recept.
          </p>

          <form onSubmit={(e) => void handleAcceptNew(e)} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="invite-name"
                className="block text-[14px] font-semibold text-[var(--ink)]"
              >
                Ditt namn
              </label>
              <input
                id="invite-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="T.ex. Anna"
                className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="invite-email"
                className="block text-[14px] font-semibold text-[var(--ink)]"
              >
                E-postadress
              </label>
              <input
                id="invite-email"
                type="email"
                autoComplete="email"
                readOnly={Boolean(inspection.invitedEmail)}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="din@epost.se"
                className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[16px] text-[var(--ink)] outline-none read-only:opacity-75 placeholder:text-[var(--muted)]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="invite-password"
                className="block text-[14px] font-semibold text-[var(--ink)]"
              >
                Välj lösenord (minst 6 tecken)
              </label>
              <div className="relative">
                <input
                  id="invite-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minst 6 tecken"
                  className="h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] pr-12 pl-4 text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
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
              className="flex h-[54px] w-full items-center justify-center rounded-full bg-[var(--acc)] text-[17px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
            >
              {submitting ? 'Skapar konto...' : 'Skapa konto & gå med'}
            </button>
          </form>

          <p className="mt-5 text-center text-[14px] text-[var(--muted)]">
            Har du redan ett konto?{' '}
            <Link
              to={`/logga-in?returnTo=${encodeURIComponent(`/bjud-in/${token}`)}`}
              className="font-semibold text-[var(--acc-text)] hover:underline"
            >
              Logga in här
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
