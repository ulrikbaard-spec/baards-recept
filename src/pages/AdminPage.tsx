import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Share2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { WelcomeShareCard } from '@/components/WelcomeShareCard';
import { useAuth } from '@/hooks/useAuth';
import { useHouseholds } from '@/hooks/useHouseholds';
import {
  filterAdminHouseholds,
  filterAdminUsers,
  formatAdminDateSv,
  getAiQuotaPercent,
  isUserBanned,
} from '@/lib/adminHelpers';
import {
  buildInviteUrl,
  DEFAULT_HOUSEHOLD_ID,
} from '@/lib/householdSettings';
import {
  buildInviteWelcomeMessage,
  buildNewUserWelcomeMessage,
  copyTextToClipboard,
  shareWelcomeMessage,
} from '@/lib/welcomeShare';
import {
  adminAddMember,
  adminCreateHousehold,
  adminCreateInvite,
  adminCreateUser,
  adminDeleteHousehold,
  adminDeleteUser,
  adminRemoveMember,
  adminSetUserPassword,
  adminToggleUserBan,
  adminUpdateHousehold,
  fetchAdminOverview,
} from '@/services/admin';
import type { AdminOverview } from '@/types/admin';
import type { HouseholdRole } from '@/types/household';

type AdminTab = 'users' | 'households';

export function AdminPage() {
  const { userId, isSuperAdmin, isLiveSupabase } = useAuth();
  const { refreshHouseholds } = useHouseholds();

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('users');
  const [query, setQuery] = useState('');

  // Ny användare
  const [newUserOpen, setNewUserOpen] = useState(false);
  const [nuName, setNuName] = useState('');
  const [nuEmail, setNuEmail] = useState('');
  const [nuPassword, setNuPassword] = useState('');
  const [nuHouseholdId, setNuHouseholdId] = useState('');
  const [nuRole, setNuRole] = useState<HouseholdRole>('member');
  const [nuMustChange, setNuMustChange] = useState(true);
  const [createdUserWelcome, setCreatedUserWelcome] = useState<{
    displayName: string;
    email: string;
    password: string;
    householdName: string | null;
    mustChangePassword: boolean;
  } | null>(null);

  // Per-användare state
  const [pwTargetId, setPwTargetId] = useState<string | null>(null);
  const [pwValue, setPwValue] = useState('');
  const [pwMustChange, setPwMustChange] = useState(true);
  const [addMemberUserId, setAddMemberUserId] = useState<string | null>(null);
  const [addMemberHouseholdId, setAddMemberHouseholdId] = useState('');
  const [addMemberRole, setAddMemberRole] = useState<HouseholdRole>('member');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(
    null
  );

  // Ny kokbok
  const [newHhOpen, setNewHhOpen] = useState(false);
  const [nhName, setNhName] = useState('');
  const [nhOwnerId, setNhOwnerId] = useState('');
  const [nhAiLimit, setNhAiLimit] = useState('50');
  const [nhOgEnabled, setNhOgEnabled] = useState(false);

  // Per-kokbok state
  const [editHhId, setEditHhId] = useState<string | null>(null);
  const [editHhName, setEditHhName] = useState('');
  const [editHhLimit, setEditHhLimit] = useState('50');
  const [editHhOg, setEditHhOg] = useState(false);
  const [inviteHhId, setInviteHhId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<HouseholdRole>('member');
  const [latestInviteByHh, setLatestInviteByHh] = useState<
    Record<
      string,
      {
        url: string;
        email: string | null;
        role: HouseholdRole;
        householdName: string;
      }
    >
  >({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteHhId, setConfirmDeleteHhId] = useState<string | null>(
    null
  );

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((prev) => (prev === msg ? null : prev)), 3200);
  };

  const loadOverview = useCallback(async () => {
    if (!isSuperAdmin || !isLiveSupabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setOverview(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Kunde inte hämta admin-översikten.'
      );
    } finally {
      setLoading(false);
    }
  }, [isLiveSupabase, isSuperAdmin]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredUsers = useMemo(
    () => filterAdminUsers(overview?.users ?? [], query),
    [overview?.users, query]
  );

  const filteredHouseholds = useMemo(
    () => filterAdminHouseholds(overview?.households ?? [], query),
    [overview?.households, query]
  );

  const copyText = async (key: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    }
  };

  const handleShareInvite = async (
    key: string,
    msg: { subject: string; body: string },
    url: string
  ) => {
    const res = await shareWelcomeMessage({
      title: msg.subject,
      text: msg.body,
      url,
    });
    if (res === 'shared' || res === 'copied') {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    }
  };

  const runAction = async (
    fn: () => Promise<unknown>,
    successMsg: string,
    alsoRefreshHouseholds = false
  ) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      flash(successMsg);
      await loadOverview();
      if (alsoRefreshHouseholds) {
        await refreshHouseholds();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Åtgärden misslyckades.'
      );
    } finally {
      setBusy(false);
    }
  };

  if (!isLiveSupabase || !isSuperAdmin) {
    return (
      <div className="px-5 pt-16 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--warn-soft)] text-[var(--warn-text)]">
          <ShieldCheck size={28} />
        </div>
        <h1 className="font-serif-editorial mt-4 text-[30px] font-medium text-[var(--ink)]">
          Åtkomst nekad
        </h1>
        <p className="mt-2 text-[15px] text-[var(--muted)]">
          Den här sidan är endast tillgänglig för systemadministratör i
          Supabase-läge.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--acc)] px-5 text-[15px] font-semibold text-[var(--acc-ink)]"
        >
          <ArrowLeft size={16} />
          Tillbaka till recepten
        </Link>
      </div>
    );
  }

  return (
    <div className="px-5 pt-8 pb-10">
      <header className="flex items-start justify-between gap-3">
        <div>
          <Link
            to="/mer"
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft size={14} />
            Tillbaka till Mer
          </Link>
          <div className="mt-1 flex items-center gap-2">
            <ShieldCheck size={24} className="text-[var(--acc-text)]" />
            <h1 className="font-serif-editorial text-[34px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
              Systemadmin
            </h1>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || busy}
          onClick={() => void loadOverview()}
          aria-label="Uppdatera"
          className="mt-5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)] disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
        >
          {error}
        </div>
      )}

      {feedback && (
        <div className="mt-4 rounded-2xl bg-[var(--herb-soft)] px-4 py-3 text-[14px] font-semibold text-[var(--herb-text)]">
          {feedback}
        </div>
      )}

      {/* Nyckeltal 2x2 */}
      {overview && (
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3.5">
            <div className="text-[12px] font-semibold text-[var(--muted)]">
              Användare
            </div>
            <div className="font-serif-editorial mt-1 text-[28px] leading-none font-medium text-[var(--ink)]">
              {overview.summary.totalUsers}
            </div>
          </div>
          <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3.5">
            <div className="text-[12px] font-semibold text-[var(--muted)]">
              Kokböcker
            </div>
            <div className="font-serif-editorial mt-1 text-[28px] leading-none font-medium text-[var(--ink)]">
              {overview.summary.totalHouseholds}
            </div>
          </div>
          <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3.5">
            <div className="text-[12px] font-semibold text-[var(--muted)]">
              Recept totalt
            </div>
            <div className="font-serif-editorial mt-1 text-[28px] leading-none font-medium text-[var(--ink)]">
              {overview.summary.totalRecipes}
            </div>
          </div>
          <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3.5">
            <div className="text-[12px] font-semibold text-[var(--muted)]">
              AI denna månad
            </div>
            <div className="font-serif-editorial mt-1 text-[28px] leading-none font-medium text-[var(--ink)]">
              {overview.summary.totalAiCallsThisMonth}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)]">
              ca{' '}
              {overview.summary.totalAiCostSekThisMonth
                .toFixed(2)
                .replace('.', ',')}{' '}
              kr
            </div>
          </div>
        </div>
      )}

      {/* Flikar */}
      <div className="mt-5 grid grid-cols-2 gap-1 rounded-[20px] bg-[var(--surface2)] p-1">
        <button
          type="button"
          onClick={() => {
            setTab('users');
            setQuery('');
          }}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-[16px] text-[14px] font-semibold transition-colors ${
            tab === 'users'
              ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
              : 'text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
        >
          <Users size={15} />
          Användare ({overview?.summary.totalUsers ?? 0})
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('households');
            setQuery('');
          }}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-[16px] text-[14px] font-semibold transition-colors ${
            tab === 'households'
              ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
              : 'text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
        >
          <BookOpen size={15} />
          Kokböcker ({overview?.summary.totalHouseholds ?? 0})
        </button>
      </div>

      {/* Sök + skapa-knapp */}
      <div className="mt-3.5 flex gap-2">
        <div className="linne-shadow flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3">
          <Search size={16} className="shrink-0 text-[var(--muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === 'users'
                ? 'Sök namn, e-post eller kokbok...'
                : 'Sök kokbok eller ägare...'
            }
            className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Rensa sökning"
              className="text-[var(--muted)]"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (tab === 'users') setNewUserOpen((p) => !p);
            else {
              if (!nhOwnerId && userId) setNhOwnerId(userId);
              setNewHhOpen((p) => !p);
            }
          }}
          className="inline-flex h-11 shrink-0 items-center gap-1 rounded-2xl bg-[var(--acc)] px-3.5 text-[13px] font-bold text-[var(--acc-ink)]"
        >
          <Plus size={15} strokeWidth={2.5} />
          {tab === 'users' ? 'Ny användare' : 'Ny kokbok'}
        </button>
      </div>

      {loading && !overview ? (
        <div className="py-14 text-center text-[var(--muted)]">
          Hämtar översikt...
        </div>
      ) : tab === 'users' ? (
        <div className="mt-3.5 space-y-3">
          {createdUserWelcome && (
            <WelcomeShareCard
              title="Användare skapad – dela inloggning"
              subtitle={createdUserWelcome.email}
              message={buildNewUserWelcomeMessage({
                displayName: createdUserWelcome.displayName,
                email: createdUserWelcome.email,
                password: createdUserWelcome.password,
                householdName: createdUserWelcome.householdName,
                mustChangePassword: createdUserWelcome.mustChangePassword,
              })}
              onDismiss={() => setCreatedUserWelcome(null)}
            />
          )}

          {newUserOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const capturedName = nuName.trim();
                const capturedEmail = nuEmail.trim();
                const capturedPassword = nuPassword;
                const capturedHouseholdId = nuHouseholdId || null;
                const capturedRole = nuRole;
                const capturedMustChange = nuMustChange;
                const capturedHouseholdName = capturedHouseholdId
                  ? (overview?.households.find(
                      (h) => h.id === capturedHouseholdId
                    )?.name ?? null)
                  : null;
                void runAction(
                  async () => {
                    await adminCreateUser({
                      displayName: capturedName,
                      email: capturedEmail,
                      password: capturedPassword,
                      mustChangePassword: capturedMustChange,
                      householdId: capturedHouseholdId,
                      role: capturedRole,
                    });
                    setCreatedUserWelcome({
                      displayName: capturedName,
                      email: capturedEmail,
                      password: capturedPassword,
                      householdName: capturedHouseholdName,
                      mustChangePassword: capturedMustChange,
                    });
                    setNuName('');
                    setNuEmail('');
                    setNuPassword('');
                    setNuHouseholdId('');
                    setNewUserOpen(false);
                  },
                  'Ny användare skapad!',
                  true
                );
              }}
              className="linne-shadow space-y-2.5 rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-4"
            >
              <div className="text-[14px] font-bold text-[var(--ink)]">
                Skapa ny användare
              </div>
              <input
                type="text"
                required
                placeholder="Namn"
                value={nuName}
                onChange={(e) => setNuName(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <input
                type="email"
                required
                placeholder="E-postadress"
                value={nuEmail}
                onChange={(e) => setNuEmail(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="Tillfälligt lösenord (minst 6 tecken)"
                value={nuPassword}
                onChange={(e) => setNuPassword(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <div className="flex gap-2">
                <select
                  aria-label="Startkokbok"
                  value={nuHouseholdId}
                  onChange={(e) => setNuHouseholdId(e.target.value)}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-2.5 text-[13px] text-[var(--ink)] outline-none"
                >
                  <option value="">Ingen kokbok ännu</option>
                  {(overview?.households ?? []).map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Roll"
                  value={nuRole}
                  onChange={(e) => setNuRole(e.target.value as HouseholdRole)}
                  className="h-10 shrink-0 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-2.5 text-[13px] text-[var(--ink)] outline-none"
                >
                  <option value="member">Medlem</option>
                  <option value="owner">Ägare</option>
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={nuMustChange}
                  onChange={(e) => setNuMustChange(e.target.checked)}
                  className="h-4 w-4 accent-[var(--acc)]"
                />
                <span>Kräv lösenordsbyte vid första inloggning</span>
              </label>
              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 flex-1 rounded-full bg-[var(--acc)] text-[14px] font-semibold text-[var(--acc-ink)] disabled:opacity-50"
                >
                  Skapa användare
                </button>
                <button
                  type="button"
                  onClick={() => setNewUserOpen(false)}
                  className="h-10 rounded-full border border-[var(--line2)] px-4 text-[14px] font-semibold text-[var(--ink)]"
                >
                  Avbryt
                </button>
              </div>
            </form>
          )}

          {filteredUsers.map((u) => {
            const banned = isUserBanned(u.bannedUntil);
            const isSelf = u.id === userId;
            const availableHouseholds = (overview?.households ?? []).filter(
              (h) => !u.households.some((m) => m.householdId === h.id)
            );

            return (
              <div
                key={u.id}
                className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[16px] font-bold text-[var(--ink)]">
                        {u.displayName}
                      </span>
                      {u.isSuperAdmin && (
                        <span className="rounded-full bg-[var(--acc-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--acc-text)]">
                          Admin
                        </span>
                      )}
                      {banned && (
                        <span className="rounded-full bg-[var(--warn-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--warn-text)]">
                          Avstängd
                        </span>
                      )}
                      {u.mustChangePassword && (
                        <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]">
                          Måste byta lösenord
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[13px] text-[var(--muted)]">
                      {u.email}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--muted)]">
                      Senast inloggad: {formatAdminDateSv(u.lastSignInAt)}
                    </div>
                  </div>
                </div>

                {/* Kokboksmedlemskap */}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {u.households.length === 0 ? (
                    <span className="text-[12px] text-[var(--muted)]">
                      Ingen kokbok kopplad
                    </span>
                  ) : (
                    u.households.map((m) => (
                      <span
                        key={m.householdId}
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--bg)] pr-1.5 pl-2.5 text-[12px] font-semibold text-[var(--ink)]"
                      >
                        {m.householdName}
                        <span className="opacity-60">
                          ({m.role === 'owner' ? 'ägare' : 'medlem'})
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Ta bort ${u.displayName} från ${m.householdName}`}
                          onClick={() =>
                            void runAction(
                              () =>
                                adminRemoveMember({
                                  householdId: m.householdId,
                                  userId: u.id,
                                }),
                              'Medlemskap borttaget.',
                              true
                            )
                          }
                          className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--danger)]"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))
                  )}
                </div>

                {/* Åtgärder */}
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--line)] pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPwTargetId(pwTargetId === u.id ? null : u.id);
                      setPwValue('');
                      setPwMustChange(true);
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                  >
                    <KeyRound size={12} />
                    Sätt lösenord
                  </button>

                  {availableHouseholds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (addMemberUserId === u.id) {
                          setAddMemberUserId(null);
                        } else {
                          setAddMemberUserId(u.id);
                          setAddMemberHouseholdId(availableHouseholds[0].id);
                          setAddMemberRole('member');
                        }
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                    >
                      <UserPlus size={12} />
                      Lägg till i kokbok
                    </button>
                  )}

                  {!isSelf && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () => adminToggleUserBan(u.id, !banned),
                          banned ? 'Kontot aktiverat!' : 'Kontot avstängt.'
                        )
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                    >
                      {banned ? <CheckCircle2 size={12} /> : <Ban size={12} />}
                      {banned ? 'Aktivera' : 'Stäng av'}
                    </button>
                  )}

                  {!isSelf && !u.isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteUserId(
                          confirmDeleteUserId === u.id ? null : u.id
                        )
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line)] px-3 text-[12px] font-semibold text-[var(--danger)]"
                    >
                      <Trash2 size={12} />
                      Ta bort
                    </button>
                  )}
                </div>

                {pwTargetId === u.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAction(
                        async () => {
                          await adminSetUserPassword({
                            userId: u.id,
                            password: pwValue,
                            mustChangePassword: pwMustChange,
                          });
                          setPwTargetId(null);
                          setPwValue('');
                        },
                        `Lösenord uppdaterat för ${u.displayName}.`
                      );
                    }}
                    className="mt-2.5 space-y-2 rounded-2xl bg-[var(--bg)] p-3"
                  >
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      placeholder="Nytt lösenord (minst 6 tecken)"
                      value={pwValue}
                      onChange={(e) => setPwValue(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[13px] outline-none"
                    />
                    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--muted)]">
                      <input
                        type="checkbox"
                        checked={pwMustChange}
                        onChange={(e) => setPwMustChange(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--acc)]"
                      />
                      <span>Kräv byte vid nästa inloggning</span>
                    </label>
                    <div className="flex gap-1.5">
                      <button
                        type="submit"
                        disabled={busy || pwValue.length < 6}
                        className="h-8 rounded-full bg-[var(--ink)] px-3.5 text-[12px] font-semibold text-[var(--bg)] disabled:opacity-50"
                      >
                        Spara
                      </button>
                      <button
                        type="button"
                        onClick={() => setPwTargetId(null)}
                        className="h-8 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                      >
                        Avbryt
                      </button>
                    </div>
                  </form>
                )}

                {addMemberUserId === u.id && availableHouseholds.length > 0 && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAction(
                        async () => {
                          await adminAddMember({
                            householdId:
                              addMemberHouseholdId || availableHouseholds[0].id,
                            userId: u.id,
                            role: addMemberRole,
                          });
                          setAddMemberUserId(null);
                        },
                        `${u.displayName} lades till i kokboken!`,
                        true
                      );
                    }}
                    className="mt-2.5 flex flex-wrap gap-2 rounded-2xl bg-[var(--bg)] p-3"
                  >
                    <select
                      aria-label="Välj kokbok"
                      value={addMemberHouseholdId}
                      onChange={(e) => setAddMemberHouseholdId(e.target.value)}
                      className="h-9 min-w-[140px] flex-1 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-2.5 text-[13px] outline-none"
                    >
                      {availableHouseholds.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Roll"
                      value={addMemberRole}
                      onChange={(e) =>
                        setAddMemberRole(e.target.value as HouseholdRole)
                      }
                      className="h-9 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-2.5 text-[13px] outline-none"
                    >
                      <option value="member">Medlem</option>
                      <option value="owner">Ägare</option>
                    </select>
                    <button
                      type="submit"
                      disabled={busy}
                      className="h-9 rounded-full bg-[var(--ink)] px-3.5 text-[12px] font-semibold text-[var(--bg)]"
                    >
                      Lägg till
                    </button>
                  </form>
                )}

                {confirmDeleteUserId === u.id && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--warn-soft)] p-3">
                    <span className="text-[13px] font-semibold text-[var(--warn-text)]">
                      Ta bort {u.email} permanent?
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            async () => {
                              await adminDeleteUser(u.id);
                              setConfirmDeleteUserId(null);
                            },
                            `${u.email} borttagen.`
                          )
                        }
                        className="h-8 rounded-full bg-[var(--danger)] px-3 text-[12px] font-semibold text-white"
                      >
                        Ja, ta bort
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteUserId(null)}
                        className="h-8 rounded-full bg-[var(--surface)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                      >
                        Avbryt
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-3.5 space-y-3">
          {newHhOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  async () => {
                    await adminCreateHousehold({
                      name: nhName.trim(),
                      ownerUserId: nhOwnerId || userId || undefined,
                      aiMonthlyLimit: Number(nhAiLimit) || 50,
                      ourgroceriesEnabled: nhOgEnabled,
                    });
                    setNhName('');
                    setNhAiLimit('50');
                    setNhOgEnabled(false);
                    setNewHhOpen(false);
                  },
                  'Ny kokbok skapad!',
                  true
                );
              }}
              className="linne-shadow space-y-2.5 rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-4"
            >
              <div className="text-[14px] font-bold text-[var(--ink)]">
                Skapa ny kokbok
              </div>
              <input
                type="text"
                required
                placeholder="Namn på kokbok"
                value={nhName}
                onChange={(e) => setNhName(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <div className="flex gap-2">
                <select
                  aria-label="Ägare"
                  value={nhOwnerId}
                  onChange={(e) => setNhOwnerId(e.target.value)}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-2.5 text-[13px] outline-none"
                >
                  {(overview?.users ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      Ägare: {u.displayName} ({u.email})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  aria-label="AI-gräns per månad"
                  value={nhAiLimit}
                  onChange={(e) => setNhAiLimit(e.target.value)}
                  className="h-10 w-24 shrink-0 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-2.5 text-[13px] outline-none"
                  title="AI-gräns per månad"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={nhOgEnabled}
                  onChange={(e) => setNhOgEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--acc)]"
                />
                <span>OurGroceries aktiverat</span>
              </label>
              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 flex-1 rounded-full bg-[var(--acc)] text-[14px] font-semibold text-[var(--acc-ink)] disabled:opacity-50"
                >
                  Skapa kokbok
                </button>
                <button
                  type="button"
                  onClick={() => setNewHhOpen(false)}
                  className="h-10 rounded-full border border-[var(--line2)] px-4 text-[14px] font-semibold text-[var(--ink)]"
                >
                  Avbryt
                </button>
              </div>
            </form>
          )}

          {filteredHouseholds.map((h) => {
            const quotaPct = getAiQuotaPercent(
              h.aiCallsThisMonth,
              h.aiMonthlyLimit
            );
            const isDefaultBaard = h.id === DEFAULT_HOUSEHOLD_ID;
            const latestInvite = latestInviteByHh[h.id];

            return (
              <div
                key={h.id}
                className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-serif-editorial text-[22px] leading-tight font-medium text-[var(--ink)]">
                      {h.name}
                    </h2>
                    <div className="mt-0.5 text-[12px] text-[var(--muted)]">
                      {h.memberCount}{' '}
                      {h.memberCount === 1 ? 'medlem' : 'medlemmar'} ·{' '}
                      {h.recipeCount} recept ·{' '}
                      {h.ourgroceriesEnabled
                        ? 'OurGroceries på'
                        : 'OurGroceries av'}
                    </div>
                    {h.ownerEmails.length > 0 && (
                      <div className="mt-0.5 truncate text-[12px] text-[var(--muted)]">
                        Ägare: {h.ownerEmails.join(', ')}
                      </div>
                    )}
                  </div>
                </div>

                {/* AI-kvot */}
                <div className="mt-3 rounded-xl bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-[var(--ink)]">
                      AI denna månad: {h.aiCallsThisMonth}
                      {h.aiMonthlyLimit ? ` / ${h.aiMonthlyLimit}` : ''}
                    </span>
                    <span className="text-[var(--muted)]">
                      ca {h.aiCostSekThisMonth.toFixed(2).replace('.', ',')} kr
                    </span>
                  </div>
                  {h.aiMonthlyLimit ? (
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                      <div
                        className={`h-full rounded-full ${
                          quotaPct >= 90 ? 'bg-[var(--danger)]' : 'bg-[var(--acc)]'
                        }`}
                        style={{ width: `${quotaPct}%` }}
                      />
                    </div>
                  ) : null}
                </div>

                {/* Åtgärder */}
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--line)] pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (editHhId === h.id) {
                        setEditHhId(null);
                      } else {
                        setEditHhId(h.id);
                        setEditHhName(h.name);
                        setEditHhLimit(String(h.aiMonthlyLimit ?? 50));
                        setEditHhOg(h.ourgroceriesEnabled);
                      }
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                  >
                    <Settings2 size={12} />
                    Inställningar
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setInviteHhId(inviteHhId === h.id ? null : h.id);
                      setInviteEmail('');
                      setInviteRole('member');
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                  >
                    <UserPlus size={12} />
                    Bjud in
                    {h.activeInvitations.length > 0
                      ? ` (${h.activeInvitations.length})`
                      : ''}
                  </button>

                  {!isDefaultBaard && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteHhId(
                          confirmDeleteHhId === h.id ? null : h.id
                        )
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line)] px-3 text-[12px] font-semibold text-[var(--danger)]"
                    >
                      <Trash2 size={12} />
                      Ta bort
                    </button>
                  )}
                </div>

                {editHhId === h.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAction(
                        async () => {
                          await adminUpdateHousehold({
                            householdId: h.id,
                            name: editHhName.trim(),
                            aiMonthlyLimit: Number(editHhLimit) || 50,
                            ourgroceriesEnabled: editHhOg,
                          });
                          setEditHhId(null);
                        },
                        `Inställningar sparade för ${editHhName.trim() || h.name}.`,
                        true
                      );
                    }}
                    className="mt-2.5 space-y-2 rounded-2xl bg-[var(--bg)] p-3"
                  >
                    <input
                      type="text"
                      required
                      value={editHhName}
                      onChange={(e) => setEditHhName(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[13px] outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <label className="text-[12px] font-semibold text-[var(--muted)]">
                        AI-gräns/månad:
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={editHhLimit}
                        onChange={(e) => setEditHhLimit(e.target.value)}
                        className="h-9 w-24 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-2.5 text-[13px] outline-none"
                      />
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--muted)]">
                      <input
                        type="checkbox"
                        checked={editHhOg}
                        onChange={(e) => setEditHhOg(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--acc)]"
                      />
                      <span>OurGroceries aktiverat</span>
                    </label>
                    <div className="flex gap-1.5">
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-8 rounded-full bg-[var(--ink)] px-3.5 text-[12px] font-semibold text-[var(--bg)]"
                      >
                        Spara
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditHhId(null)}
                        className="h-8 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                      >
                        Avbryt
                      </button>
                    </div>
                  </form>
                )}

                {inviteHhId === h.id && (
                  <div className="mt-2.5 space-y-2.5 rounded-2xl bg-[var(--bg)] p-3">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const capturedEmail = inviteEmail.trim() || null;
                        const capturedRole = inviteRole;
                        void runAction(async () => {
                          const res = await adminCreateInvite({
                            householdId: h.id,
                            email: capturedEmail,
                            role: capturedRole,
                          });
                          const url = buildInviteUrl(res.invitation.token);
                          setLatestInviteByHh((prev) => ({
                            ...prev,
                            [h.id]: {
                              url,
                              email: capturedEmail,
                              role: capturedRole,
                              householdName: h.name,
                            },
                          }));
                          setInviteEmail('');
                        }, 'Inbjudningslänk skapad!');
                      }}
                      className="flex flex-wrap gap-2"
                    >
                      <input
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="E-postadress (valfritt)"
                        className="h-9 min-w-[140px] flex-1 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[13px] outline-none"
                      />
                      <select
                        aria-label="Roll"
                        value={inviteRole}
                        onChange={(e) =>
                          setInviteRole(e.target.value as HouseholdRole)
                        }
                        className="h-9 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-2.5 text-[13px] outline-none"
                      >
                        <option value="member">Medlem</option>
                        <option value="owner">Ägare</option>
                      </select>
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-9 rounded-full bg-[var(--acc)] px-3.5 text-[12px] font-semibold text-[var(--acc-ink)]"
                      >
                        Skapa länk
                      </button>
                    </form>

                    {latestInvite && (
                      <WelcomeShareCard
                        title="Inbjudningslänk redo att delas"
                        subtitle={latestInvite.email ?? 'Öppen länk'}
                        copyLinkUrl={latestInvite.url}
                        shareUrl={latestInvite.url}
                        message={buildInviteWelcomeMessage({
                          householdName: latestInvite.householdName,
                          inviteUrl: latestInvite.url,
                          email: latestInvite.email,
                          role: latestInvite.role,
                        })}
                        onDismiss={() =>
                          setLatestInviteByHh((prev) => {
                            const next = { ...prev };
                            delete next[h.id];
                            return next;
                          })
                        }
                      />
                    )}

                    {h.activeInvitations.length > 0 && (
                      <div className="space-y-1">
                        {h.activeInvitations.map((inv) => {
                          const url = buildInviteUrl(inv.token);
                          const msg = buildInviteWelcomeMessage({
                            householdName: h.name,
                            inviteUrl: url,
                            email: inv.email,
                            role: inv.role,
                          });
                          return (
                            <div
                              key={inv.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-[12px]"
                            >
                              <span className="min-w-0 truncate text-[var(--ink)]">
                                {inv.email ?? 'Öppen länk'} (
                                {inv.role === 'owner' ? 'ägare' : 'medlem'})
                              </span>
                              <div className="flex shrink-0 items-center gap-2">
                                <a
                                  href={msg.mailtoUrl}
                                  aria-label="Skicka med mejl"
                                  className="inline-flex items-center gap-1 font-semibold text-[var(--acc-text)]"
                                >
                                  <Mail size={12} />
                                  Mejl
                                </a>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleShareInvite(
                                      `share-${inv.id}`,
                                      msg,
                                      url
                                    )
                                  }
                                  aria-label="Dela inbjudan"
                                  className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]"
                                >
                                  {copiedKey === `share-${inv.id}` ? (
                                    <Check size={12} />
                                  ) : (
                                    <Share2 size={12} />
                                  )}
                                  {copiedKey === `share-${inv.id}`
                                    ? 'Delad'
                                    : 'Dela'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void copyText(inv.id, url)}
                                  className="inline-flex items-center gap-1 font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                                >
                                  {copiedKey === inv.id ? (
                                    <Check size={12} />
                                  ) : (
                                    <Copy size={12} />
                                  )}
                                  {copiedKey === inv.id
                                    ? 'Kopierad'
                                    : 'Kopiera'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {confirmDeleteHhId === h.id && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--warn-soft)] p-3">
                    <span className="text-[13px] font-semibold text-[var(--warn-text)]">
                      Ta bort {h.name} och alla recept i den?
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            async () => {
                              await adminDeleteHousehold(h.id);
                              setConfirmDeleteHhId(null);
                            },
                            `${h.name} borttagen.`,
                            true
                          )
                        }
                        className="h-8 rounded-full bg-[var(--danger)] px-3 text-[12px] font-semibold text-white"
                      >
                        Ja, ta bort
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteHhId(null)}
                        className="h-8 rounded-full bg-[var(--surface)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                      >
                        Avbryt
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
