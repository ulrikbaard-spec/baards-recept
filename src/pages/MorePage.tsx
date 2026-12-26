import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Pencil,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { WelcomeShareCard } from '@/components/WelcomeShareCard';
import { useAuth } from '@/hooks/useAuth';
import { useHouseholds } from '@/hooks/useHouseholds';
import {
  usePreferences,
  type ThemePreference,
  type UnitPreference,
} from '@/hooks/usePreferences';
import { useRecipes } from '@/hooks/useRecipes';
import { useShoppingList } from '@/hooks/useShoppingList';
import {
  buildFamilyExportPayload,
  downloadJsonExport,
  parseFamilyBackupJson,
  type ParsedBackupPreview,
} from '@/lib/exportData';
import {
  buildInviteUrl,
  DEFAULT_NEW_HOUSEHOLD_AISLES,
} from '@/lib/householdSettings';
import {
  buildInviteWelcomeMessage,
  copyTextToClipboard,
  shareWelcomeMessage,
} from '@/lib/welcomeShare';
import { DEFAULT_PANTRY_STAPLES } from '@/lib/pantry';
import { fetchMonthlyAiUsage, type MonthlyAiUsage } from '@/services/aiUsage';
import {
  disconnectOurGroceries,
  fetchOurGroceriesStatus,
  saveOurGroceriesCredentials,
  type OurGroceriesConnectionStatus,
} from '@/services/ourGroceries';
import type { HouseholdRole } from '@/types/household';
import { SHOPPING_AISLES } from '@/types/shopping';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const UNIT_OPTIONS: readonly { value: UnitPreference; label: string }[] = [
  { value: 'metric', label: 'Metriskt (dl, msk, g)' },
  { value: 'us', label: 'US (cups, oz, °F)' },
];

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Ljust' },
  { value: 'dark', label: 'Mörkt' },
  { value: 'system', label: 'System' },
];

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('sv-SE', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return iso;
  }
}

export function MorePage() {
  const {
    member,
    userId,
    isSuperAdmin,
    isLiveSupabase,
    updatePassword,
    signOut,
  } = useAuth();
  const {
    households,
    activeHousehold,
    activeHouseholdId,
    members,
    invitations,
    isOwner,
    activeAisles,
    activePantryStaples,
    ourGroceriesEnabled,
    switchHousehold,
    createHousehold,
    renameHousehold,
    updateSettings,
    createInvitation,
    revokeInvitation,
    removeMember,
    leaveActiveHousehold,
    refreshHouseholds,
  } = useHouseholds();
  const { units, theme, setUnits, setTheme } = usePreferences();
  const { recipes, metaMap, addRecipe, setAllRecipesGlobal } = useRecipes();
  const { items: shoppingItems, uncheckedCount } = useShoppingList();
  const [updatingGlobalAll, setUpdatingGlobalAll] = useState(false);

  const [exported, setExported] = useState(false);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [backupPreview, setBackupPreview] = useState<ParsedBackupPreview | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [importingBackup, setImportingBackup] = useState(false);
  const [importedBackupCount, setImportedBackupCount] = useState<number | null>(null);

  // Hushållshantering
  const [hhError, setHhError] = useState<string | null>(null);
  const [hhSuccess, setHhSuccess] = useState<string | null>(null);
  const [newBookOpen, setNewBookOpen] = useState(false);
  const [newBookName, setNewBookName] = useState('');
  const [creatingBook, setCreatingBook] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Inbjudningar
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<HouseholdRole>('member');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInvite, setLatestInvite] = useState<{
    url: string;
    email: string | null;
    role: HouseholdRole;
  } | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Skafferi & butikskategorier
  const [newStapleText, setNewStapleText] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [newAisleText, setNewAisleText] = useState('');
  const [aislesOpen, setAislesOpen] = useState(false);

  // OurGroceries-koppling per kokbok
  const [ogStatus, setOgStatus] = useState<OurGroceriesConnectionStatus | null>(
    null
  );
  const [ogStatusLoading, setOgStatusLoading] = useState(false);
  const [ogEditOpen, setOgEditOpen] = useState(false);
  const [ogEmailInput, setOgEmailInput] = useState('');
  const [ogPasswordInput, setOgPasswordInput] = useState('');
  const [ogShowPassword, setOgShowPassword] = useState(false);
  const [ogDefaultListInput, setOgDefaultListInput] = useState('');
  const [ogSaving, setOgSaving] = useState(false);
  const [ogError, setOgError] = useState<string | null>(null);
  const [ogSuccess, setOgSuccess] = useState<string | null>(null);
  const [ogConfirmDisconnect, setOgConfirmDisconnect] = useState(false);

  // Lösenordsbyte
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaved, setPwSaved] = useState(false);

  const [aiUsage, setAiUsage] = useState<MonthlyAiUsage | null>(null);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installedApp, setInstalledApp] = useState(false);

  useEffect(() => {
    void fetchMonthlyAiUsage(activeHouseholdId).then(setAiUsage);
  }, [activeHouseholdId]);

  useEffect(() => {
    if (!isLiveSupabase || !activeHouseholdId) {
      setOgStatus(null);
      return;
    }
    let cancelled = false;
    setOgStatusLoading(true);
    setOgEditOpen(false);
    setOgPasswordInput('');
    setOgError(null);
    setOgSuccess(null);
    setOgConfirmDisconnect(false);
    void fetchOurGroceriesStatus(activeHouseholdId)
      .then((res) => {
        if (cancelled) return;
        setOgStatus(res);
        setOgDefaultListInput(
          res.configured ? res.defaultListName || '' : ''
        );
      })
      .finally(() => {
        if (!cancelled) setOgStatusLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeHouseholdId, isLiveSupabase]);

  useEffect(() => {
    setRenaming(false);
    setConfirmLeave(false);
    setConfirmRemoveUserId(null);
    setLatestInvite(null);
    setHhError(null);
  }, [activeHouseholdId]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalledApp(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const flashSuccess = (msg: string) => {
    setHhSuccess(msg);
    setTimeout(() => setHhSuccess((prev) => (prev === msg ? null : prev)), 3000);
  };

  const totalCooked = Object.values(metaMap).reduce(
    (sum, m) => sum + m.cookCount,
    0
  );

  const ownerCount = members.filter((m) => m.role === 'owner').length;
  const canLeaveCurrent = Boolean(
    activeHousehold &&
      households.length > 1 &&
      (activeHousehold.role !== 'owner' || ownerCount > 1)
  );

  const handleExport = () => {
    const payload = buildFamilyExportPayload({
      recipes,
      metaMap,
      shoppingItems,
      exportedBy: member?.email ?? null,
    });
    downloadJsonExport(payload);
    setExported(true);
    setTimeout(() => setExported(false), 2600);
  };

  const handleBackupFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupError(null);
    setImportedBackupCount(null);
    try {
      const text = await file.text();
      const preview = parseFamilyBackupJson(text, recipes);
      setBackupPreview(preview);
    } catch (err) {
      setBackupPreview(null);
      setBackupError(
        err instanceof Error ? err.message : 'Kunde inte läsa säkerhetskopian.'
      );
    }
  };

  const handleConfirmBackupImport = async () => {
    if (!backupPreview || backupPreview.newDrafts.length === 0) return;
    setImportingBackup(true);
    setBackupError(null);
    let added = 0;
    try {
      for (const draft of backupPreview.newDrafts) {
        await addRecipe(draft);
        added += 1;
      }
      setBackupPreview(null);
      setImportedBackupCount(added);
      setTimeout(() => setImportedBackupCount(null), 5000);
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? `Avbröts efter ${added} recept: ${err.message}`
          : 'Kunde inte importera alla recept.'
      );
    } finally {
      setImportingBackup(false);
    }
  };

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setInstalledApp(true);
      setInstallPrompt(null);
    }
  };

  const handleCopyInviteUrl = async (id: string, url: string) => {
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedInviteId(id);
      setTimeout(() => setCopiedInviteId(null), 2200);
    }
  };

  const handleShareInvite = async (
    id: string,
    msg: { subject: string; body: string },
    url: string
  ) => {
    const res = await shareWelcomeMessage({
      title: msg.subject,
      text: msg.body,
      url,
    });
    if (res === 'shared' || res === 'copied') {
      setCopiedInviteId(`share-${id}`);
      setTimeout(() => setCopiedInviteId(null), 2200);
    }
  };

  const savePantryList = async (next: string[]) => {
    setSavingSettings(true);
    setHhError(null);
    try {
      const cleaned = [
        ...new Set(
          next.map((s) => s.trim().toLowerCase()).filter((s) => s.length > 0)
        ),
      ];
      await updateSettings({ pantry_staples: cleaned });
    } catch (err) {
      setHhError(
        err instanceof Error ? err.message : 'Kunde inte spara basvaror.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const saveAislesList = async (next: string[]) => {
    const cleaned = next.map((a) => a.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    setSavingSettings(true);
    setHhError(null);
    try {
      await updateSettings({ shopping_aisles: cleaned });
    } catch (err) {
      setHhError(
        err instanceof Error ? err.message : 'Kunde inte spara butikskategorier.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const moveAisle = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= activeAisles.length) return;
    const copy = [...activeAisles];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    void saveAislesList(copy);
  };

  return (
    <div className="px-5 pt-10 pb-8">
      <h1 className="font-serif-editorial text-[36px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
        Mer
      </h1>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3 text-center">
          <div className="font-serif-editorial text-[26px] leading-none font-medium text-[var(--ink)]">
            {recipes.length}
          </div>
          <div className="mt-1 text-[12px] font-medium text-[var(--muted)]">Recept</div>
        </div>
        <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3 text-center">
          <div className="font-serif-editorial text-[26px] leading-none font-medium text-[var(--ink)]">
            {totalCooked}
          </div>
          <div className="mt-1 text-[12px] font-medium text-[var(--muted)]">Lagade</div>
        </div>
        <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3 text-center">
          <div className="font-serif-editorial text-[26px] leading-none font-medium text-[var(--ink)]">
            {uncheckedCount}
          </div>
          <div className="mt-1 text-[12px] font-medium text-[var(--muted)]">I listan</div>
        </div>
      </div>

      {/* Kokböcker & medlemmar */}
      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-bold text-[var(--ink)]">
            <Users size={16} className="text-[var(--muted)]" />
            <span>Kokbok & medlemmar</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewBookOpen((prev) => !prev);
              setHhError(null);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--acc-soft)] px-3 text-[12px] font-bold text-[var(--acc-text)] transition-opacity hover:opacity-90"
          >
            <Plus size={13} strokeWidth={2.5} />
            Skapa ny kokbok
          </button>
        </div>

        {hhError && (
          <div
            role="alert"
            className="mb-2.5 rounded-2xl bg-[var(--warn-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--warn-text)]"
          >
            {hhError}
          </div>
        )}

        {hhSuccess && (
          <div className="mb-2.5 rounded-2xl bg-[var(--herb-soft)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--herb-text)]">
            {hhSuccess}
          </div>
        )}

        {newBookOpen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = newBookName.trim();
              if (!trimmed) return;
              setCreatingBook(true);
              setHhError(null);
              void createHousehold(trimmed)
                .then((created) => {
                  setNewBookName('');
                  setNewBookOpen(false);
                  flashSuccess(`Skapade och bytte till ${created.name}!`);
                })
                .catch((err) =>
                  setHhError(
                    err instanceof Error
                      ? err.message
                      : 'Kunde inte skapa kokboken.'
                  )
                )
                .finally(() => setCreatingBook(false));
            }}
            className="linne-shadow mb-3 rounded-[20px] bg-[var(--surface)] p-3.5"
          >
            <div className="mb-2 text-[13px] font-bold text-[var(--ink)]">
              Ny egen kokbok / hushåll
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                autoFocus
                value={newBookName}
                onChange={(e) => setNewBookName(e.target.value)}
                placeholder="T.ex. Sommarstugan, Mormors recept..."
                className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <button
                type="submit"
                disabled={creatingBook || !newBookName.trim()}
                className="h-10 shrink-0 rounded-xl bg-[var(--acc)] px-4 text-[13px] font-semibold text-[var(--acc-ink)] disabled:opacity-50"
              >
                {creatingBook ? 'Skapar...' : 'Skapa'}
              </button>
            </div>
          </form>
        )}

        {households.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {households.map((h) => {
              const active = h.id === activeHouseholdId;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    if (!active) void switchHousehold(h.id);
                  }}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                      : 'border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface2)]'
                  }`}
                >
                  <BookOpen size={13} />
                  {h.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] px-4 py-1">
          {activeHousehold && (
            <div className="border-b border-[var(--line)] py-3">
              {renaming ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = renameText.trim();
                    if (!trimmed) return;
                    setHhError(null);
                    void renameHousehold(trimmed)
                      .then(() => {
                        setRenaming(false);
                        flashSuccess('Namnet är uppdaterat!');
                      })
                      .catch((err) =>
                        setHhError(
                          err instanceof Error
                            ? err.message
                            : 'Kunde inte byta namn.'
                        )
                      );
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    autoFocus
                    value={renameText}
                    onChange={(e) => setRenameText(e.target.value)}
                    className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-xl bg-[var(--ink)] px-3.5 text-[13px] font-semibold text-[var(--bg)]"
                  >
                    Spara
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenaming(false)}
                    className="h-10 rounded-xl border border-[var(--line2)] px-3 text-[13px] font-semibold text-[var(--ink)]"
                  >
                    Avbryt
                  </button>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-serif-editorial text-[22px] leading-tight font-medium text-[var(--ink)]">
                      {activeHousehold.name}
                    </div>
                    <div className="text-[12px] text-[var(--muted)]">
                      {members.length}{' '}
                      {members.length === 1 ? 'medlem' : 'medlemmar'} · Din roll:{' '}
                      {activeHousehold.role === 'owner' ? 'Ägare' : 'Medlem'}
                    </div>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setRenameText(activeHousehold.name);
                        setRenaming(true);
                      }}
                      aria-label="Byt namn på kokboken"
                      className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
                    >
                      <Pencil size={12} />
                      Byt namn
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {members.map((m) => {
            const isCurrent =
              m.user_id === userId ||
              (m.email && m.email.toLowerCase() === member?.email.toLowerCase());
            const isLastOwner = m.role === 'owner' && ownerCount <= 1;
            const canRemove = isOwner && !isCurrent && !isLastOwner && isLiveSupabase;
            const confirming = confirmRemoveUserId === m.user_id;

            return (
              <div
                key={m.user_id}
                className="flex min-h-[60px] flex-wrap items-center gap-3 border-b border-[var(--line)] py-2 last:border-b-0"
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-bold text-[#2A211B]"
                  style={{ backgroundColor: m.avatar_bg }}
                >
                  {m.initial}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[16px] font-semibold text-[var(--ink)]">
                      {m.display_name}
                    </span>
                    {m.role === 'owner' && (
                      <span className="rounded-full bg-[var(--acc-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--acc-text)]">
                        Ägare
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[13px] text-[var(--muted)]">
                    {m.email}
                  </div>
                </div>

                {isCurrent ? (
                  <span className="rounded-full bg-[var(--herb-soft)] px-2.5 py-1 text-[12px] font-bold text-[var(--herb-text)]">
                    Inloggad
                  </span>
                ) : canRemove ? (
                  confirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setHhError(null);
                          void removeMember(m.user_id)
                            .then(() => {
                              setConfirmRemoveUserId(null);
                              flashSuccess(`${m.display_name} togs bort.`);
                            })
                            .catch((err) =>
                              setHhError(
                                err instanceof Error
                                  ? err.message
                                  : 'Kunde inte ta bort medlemmen.'
                              )
                            );
                        }}
                        className="h-8 rounded-full bg-[var(--danger)] px-3 text-[12px] font-semibold text-white"
                      >
                        Ta bort
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveUserId(null)}
                        className="h-8 rounded-full border border-[var(--line2)] px-2.5 text-[12px] font-semibold text-[var(--ink)]"
                      >
                        Avbryt
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveUserId(m.user_id)}
                      aria-label={`Ta bort ${m.display_name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--danger)]"
                    >
                      <Trash2 size={15} />
                    </button>
                  )
                ) : null}
              </div>
            );
          })}

          {canLeaveCurrent && (
            <div className="border-t border-[var(--line)] py-3">
              {!confirmLeave ? (
                <button
                  type="button"
                  onClick={() => setConfirmLeave(true)}
                  className="text-[13px] font-semibold text-[var(--danger)] hover:underline"
                >
                  Lämna {activeHousehold?.name}
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] text-[var(--ink)]">
                    Lämna den här kokboken?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setHhError(null);
                      void leaveActiveHousehold()
                        .then(() => {
                          setConfirmLeave(false);
                          flashSuccess('Du lämnade kokboken.');
                        })
                        .catch((err) =>
                          setHhError(
                            err instanceof Error
                              ? err.message
                              : 'Kunde inte lämna kokboken.'
                          )
                        );
                    }}
                    className="h-8 rounded-full bg-[var(--danger)] px-3 text-[12px] font-semibold text-white"
                  >
                    Ja, lämna
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(false)}
                    className="h-8 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                  >
                    Avbryt
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Inbjudningar (endast för ägare i live-läge) */}
        {isOwner && isLiveSupabase && activeHousehold && (
          <div className="linne-shadow mt-3 rounded-[22px] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-2 text-[14px] font-bold text-[var(--ink)]">
              <UserPlus size={15} className="text-[var(--acc-text)]" />
              <span>Bjud in till {activeHousehold.name}</span>
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted)]">
              Skapa en inbjudningslänk och dela den via sms eller mejl. Den
              gäller i 7 dagar.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const capturedEmail = inviteEmail.trim() || null;
                const capturedRole = inviteRole;
                setCreatingInvite(true);
                setHhError(null);
                setLatestInvite(null);
                void createInvitation({
                  email: capturedEmail,
                  role: capturedRole,
                })
                  .then((inv) => {
                    const url = buildInviteUrl(inv.token);
                    setInviteEmail('');
                    setLatestInvite({
                      url,
                      email: capturedEmail,
                      role: capturedRole,
                    });
                    flashSuccess('Inbjudningslänk skapad!');
                  })
                  .catch((err) =>
                    setHhError(
                      err instanceof Error
                        ? err.message
                        : 'Kunde inte skapa inbjudan.'
                    )
                  )
                  .finally(() => setCreatingInvite(false));
              }}
              className="mt-3 space-y-2"
            >
              <div className="flex gap-2">
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="E-postadress (valfritt)"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                />
                <select
                  aria-label="Roll för inbjudan"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as HouseholdRole)}
                  className="h-10 shrink-0 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-2.5 text-[13px] font-semibold text-[var(--ink)] outline-none"
                >
                  <option value="member">Medlem</option>
                  <option value="owner">Ägare</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={creatingInvite}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--acc)] px-4 text-[14px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
              >
                <UserPlus size={15} />
                {creatingInvite ? 'Skapar länk...' : 'Skapa inbjudningslänk'}
              </button>
            </form>

            {latestInvite && (
              <div className="mt-3">
                <WelcomeShareCard
                  title="Ny länk redo att delas"
                  subtitle={latestInvite.email ?? 'Öppen länk'}
                  copyLinkUrl={latestInvite.url}
                  shareUrl={latestInvite.url}
                  message={buildInviteWelcomeMessage({
                    householdName: activeHousehold.name,
                    inviteUrl: latestInvite.url,
                    email: latestInvite.email,
                    role: latestInvite.role,
                  })}
                  onDismiss={() => setLatestInvite(null)}
                />
              </div>
            )}

            {invitations.length > 0 && (
              <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                <div className="mb-1.5 text-[12px] font-bold text-[var(--muted)]">
                  Aktiva inbjudningar ({invitations.length})
                </div>
                <div className="space-y-1.5">
                  {invitations.map((inv) => {
                    const url = buildInviteUrl(inv.token);
                    const msg = buildInviteWelcomeMessage({
                      householdName: activeHousehold.name,
                      inviteUrl: url,
                      email: inv.email,
                      role: inv.role,
                    });
                    return (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-[13px]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-[var(--ink)]">
                            {inv.email ?? 'Öppen länk'}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {inv.role === 'owner' ? 'Ägare' : 'Medlem'} · t.o.m.{' '}
                            {formatShortDate(inv.expires_at)}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <a
                            href={msg.mailtoUrl}
                            aria-label="Skicka med mejl"
                            title="Skicka med mejl"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-[var(--acc-text)]"
                          >
                            <Mail size={14} />
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              void handleShareInvite(inv.id, msg, url)
                            }
                            aria-label="Dela inbjudan"
                            title="Dela inbjudan"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)]"
                          >
                            {copiedInviteId === `share-${inv.id}` ? (
                              <Check size={14} className="text-[var(--herb)]" />
                            ) : (
                              <Share2 size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyInviteUrl(inv.id, url)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--line2)] bg-[var(--surface)] px-2.5 text-[12px] font-semibold text-[var(--ink)]"
                          >
                            {copiedInviteId === inv.id ? (
                              <Check size={13} className="text-[var(--herb)]" />
                            ) : (
                              <Copy size={13} />
                            )}
                            {copiedInviteId === inv.id ? 'Kopierad' : 'Kopiera'}
                          </button>
                          <button
                            type="button"
                            aria-label="Återkalla inbjudan"
                            onClick={() => {
                              setHhError(null);
                              void revokeInvitation(inv.id).catch((err) =>
                                setHhError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Kunde inte återkalla inbjudan.'
                                )
                              );
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--danger)]"
                          >
                            <X size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
        {/* Global delning för hela kokboken */}
        {isOwner && isLiveSupabase && activeHousehold && recipes.length > 0 && (
          <div className="linne-shadow mt-3 rounded-[22px] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-2 text-[14px] font-bold text-[var(--ink)]">
              <Globe size={15} className="text-[var(--herb-text)]" />
              <span>Global delning</span>
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted)]">
              {recipes.filter((r) => r.is_global !== false).length} av{' '}
              {recipes.length} recept delas globalt (anonymt — utan ditt namn
              eller kokboksnamn).
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={updatingGlobalAll}
                onClick={() => {
                  setUpdatingGlobalAll(true);
                  setHhError(null);
                  void setAllRecipesGlobal(true)
                    .then((count) =>
                      flashSuccess(`${count} recept delas nu globalt!`)
                    )
                    .catch((err) =>
                      setHhError(
                        err instanceof Error
                          ? err.message
                          : 'Kunde inte uppdatera global delning.'
                      )
                    )
                    .finally(() => setUpdatingGlobalAll(false));
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--herb-soft)] px-3.5 text-[13px] font-semibold text-[var(--herb-text)] disabled:opacity-50"
              >
                <Globe size={14} />
                Gör alla globala
              </button>
              <button
                type="button"
                disabled={updatingGlobalAll}
                onClick={() => {
                  setUpdatingGlobalAll(true);
                  setHhError(null);
                  void setAllRecipesGlobal(false)
                    .then((count) =>
                      flashSuccess(`${count} recept är nu privata.`)
                    )
                    .catch((err) =>
                      setHhError(
                        err instanceof Error
                          ? err.message
                          : 'Kunde inte uppdatera global delning.'
                      )
                    )
                    .finally(() => setUpdatingGlobalAll(false));
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[13px] font-semibold text-[var(--ink)] disabled:opacity-50"
              >
                <Lock size={14} />
                Gör alla privata
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="mt-6">
        <div className="mb-2 text-[14px] font-bold text-[var(--ink)]">Standardmått</div>
        <div className="grid grid-cols-2 gap-1 rounded-[20px] bg-[var(--surface2)] p-1">
          {UNIT_OPTIONS.map((opt) => {
            const active = units === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setUnits(opt.value)}
                className={`h-11 rounded-[16px] px-2 text-[14px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-5">
        <div className="mb-2 text-[14px] font-bold text-[var(--ink)]">Utseende</div>
        <div className="grid grid-cols-3 gap-1 rounded-[20px] bg-[var(--surface2)] p-1">
          {THEME_OPTIONS.map((opt) => {
            const active = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTheme(opt.value)}
                className={`h-11 rounded-[16px] text-[15px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Skafferi / Basvaror */}
      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[14px] font-bold text-[var(--ink)]">
            Skafferi / Basvaror
          </span>
          {(isOwner || !isLiveSupabase) && (
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => void savePantryList([...DEFAULT_PANTRY_STAPLES])}
              className="text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-50"
            >
              Återställ standard
            </button>
          )}
        </div>
        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
          <p className="text-[13px] leading-relaxed text-[var(--muted)]">
            Dessa varor är automatiskt urkryssade när du skickar recept eller
            veckomenyn till inköpslistan.
            {isLiveSupabase && !isOwner && (
              <> Ägaren av kokboken kan ändra basvarorna.</>
            )}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {activePantryStaples.map((staple) => (
              <span
                key={staple}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3 text-[13px] font-semibold text-[var(--ink)]"
              >
                {staple}
                {(isOwner || !isLiveSupabase) && (
                  <button
                    type="button"
                    disabled={savingSettings}
                    aria-label={`Ta bort ${staple}`}
                    onClick={() =>
                      void savePantryList(
                        activePantryStaples.filter((s) => s !== staple)
                      )
                    }
                    className="ml-0.5 text-[var(--muted)] hover:text-[var(--danger)]"
                  >
                    <X size={13} />
                  </button>
                )}
              </span>
            ))}
          </div>
          {(isOwner || !isLiveSupabase) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = newStapleText.trim();
                if (!trimmed) return;
                void savePantryList([...activePantryStaples, trimmed]).then(() =>
                  setNewStapleText('')
                );
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                value={newStapleText}
                onChange={(e) => setNewStapleText(e.target.value)}
                placeholder="Lägg till basvara, t.ex. soja..."
                className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <button
                type="submit"
                disabled={!newStapleText.trim() || savingSettings}
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-[var(--ink)] px-3.5 text-[13px] font-semibold text-[var(--bg)] disabled:opacity-40"
              >
                <Plus size={14} />
                Lägg till
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Butikskategorier */}
      <section className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setAislesOpen((prev) => !prev)}
            className="text-[14px] font-bold text-[var(--ink)]"
          >
            Butikskategorier ({activeAisles.length})
          </button>
          <button
            type="button"
            onClick={() => setAislesOpen((prev) => !prev)}
            className="text-[12px] font-semibold text-[var(--acc-text)]"
          >
            {aislesOpen ? 'Dölj' : 'Visa'}
          </button>
        </div>

        {aislesOpen && (
          <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-[13px] text-[var(--muted)]">
                Ordning i inköpslistan för {activeHousehold?.name}.
              </p>
              {(isOwner || !isLiveSupabase) && (
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() =>
                    void saveAislesList(
                      ourGroceriesEnabled
                        ? [...SHOPPING_AISLES]
                        : [...DEFAULT_NEW_HOUSEHOLD_AISLES]
                    )
                  }
                  className="shrink-0 text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  Återställ
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {activeAisles.map((aisle, idx) => (
                <div
                  key={aisle}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-[14px]"
                >
                  <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                    {aisle}
                  </span>
                  {(isOwner || !isLiveSupabase) && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0 || savingSettings}
                        onClick={() => moveAisle(idx, -1)}
                        aria-label={`Flytta upp ${aisle}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] disabled:opacity-30"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={
                          idx === activeAisles.length - 1 || savingSettings
                        }
                        onClick={() => moveAisle(idx, 1)}
                        aria-label={`Flytta ner ${aisle}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] disabled:opacity-30"
                      >
                        <ArrowDown size={14} />
                      </button>
                      {activeAisles.length > 1 && (
                        <button
                          type="button"
                          disabled={savingSettings}
                          onClick={() =>
                            void saveAislesList(
                              activeAisles.filter((a) => a !== aisle)
                            )
                          }
                          aria-label={`Ta bort ${aisle}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--danger)]"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {(isOwner || !isLiveSupabase) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = newAisleText.trim();
                  if (!trimmed) return;
                  if (
                    activeAisles.some(
                      (a) => a.toLowerCase() === trimmed.toLowerCase()
                    )
                  ) {
                    setNewAisleText('');
                    return;
                  }
                  void saveAislesList([...activeAisles, trimmed]).then(() =>
                    setNewAisleText('')
                  );
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  value={newAisleText}
                  onChange={(e) => setNewAisleText(e.target.value)}
                  placeholder="Ny kategori, t.ex. Asiatiskt..."
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                />
                <button
                  type="submit"
                  disabled={!newAisleText.trim() || savingSettings}
                  className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-[var(--ink)] px-3.5 text-[13px] font-semibold text-[var(--bg)] disabled:opacity-40"
                >
                  <Plus size={14} />
                  Lägg till
                </button>
              </form>
            )}
          </div>
        )}
      </section>

      {isLiveSupabase && activeHousehold && (
        <section className="mt-6">
          <div className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[var(--ink)]">
            <ShoppingCart size={16} className="text-[var(--muted)]" />
            <span>OurGroceries</span>
          </div>
          <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
            {ogStatusLoading ? (
              <p className="text-[13px] text-[var(--muted)]">
                Kontrollerar koppling...
              </p>
            ) : ogStatus?.configured && ogStatus.ourgroceriesEnabled ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--herb-soft)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--herb-text)]">
                        <Check size={12} strokeWidth={2.8} />
                        Kopplad
                      </span>
                      {ogStatus.source === 'env' && (
                        <span className="text-[11px] font-medium text-[var(--muted)]">
                          (servernyckel)
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[14px] font-medium text-[var(--ink)]">
                      Konto: {ogStatus.accountLabel ?? '–'}
                    </p>
                    {ogStatus.defaultListName && (
                      <p className="text-[13px] text-[var(--muted)]">
                        Standardlista: {ogStatus.defaultListName}
                      </p>
                    )}
                  </div>
                </div>

                {isOwner && !ogEditOpen && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOgEditOpen(true);
                        setOgError(null);
                        setOgSuccess(null);
                        setOgConfirmDisconnect(false);
                        setOgPasswordInput('');
                        setOgDefaultListInput(ogStatus.defaultListName || '');
                      }}
                      className="h-9 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-4 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
                    >
                      Ändra inloggning
                    </button>

                    {!ogConfirmDisconnect ? (
                      <button
                        type="button"
                        onClick={() => setOgConfirmDisconnect(true)}
                        className="h-9 rounded-full border border-[var(--line)] px-4 text-[13px] font-semibold text-[var(--danger)] hover:bg-[var(--surface2)]"
                      >
                        Koppla bort
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={ogSaving}
                          onClick={() => {
                            setOgSaving(true);
                            setOgError(null);
                            void disconnectOurGroceries(activeHouseholdId)
                              .then(async () => {
                                setOgConfirmDisconnect(false);
                                setOgSuccess('OurGroceries kopplades bort.');
                                setOgStatus({
                                  configured: false,
                                  source: 'none',
                                  accountLabel: null,
                                  defaultListName: '',
                                  ourgroceriesEnabled: false,
                                });
                                setOgDefaultListInput('');
                                await refreshHouseholds();
                              })
                              .catch((err) =>
                                setOgError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Kunde inte koppla bort OurGroceries.'
                                )
                              )
                              .finally(() => setOgSaving(false));
                          }}
                          className="h-9 rounded-full bg-[var(--danger)] px-3.5 text-[12px] font-semibold text-white disabled:opacity-50"
                        >
                          Ja, koppla bort
                        </button>
                        <button
                          type="button"
                          onClick={() => setOgConfirmDisconnect(false)}
                          className="h-9 rounded-full border border-[var(--line2)] px-3 text-[12px] font-semibold text-[var(--ink)]"
                        >
                          Avbryt
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {!isOwner && (
                  <p className="text-[12px] text-[var(--muted)]">
                    Ägaren av kokboken kan koppla eller ändra OurGroceries.
                  </p>
                )}
              </div>
            ) : !isOwner ? (
              <p className="text-[13px] leading-relaxed text-[var(--muted)]">
                OurGroceries är inte kopplat för {activeHousehold.name}. Ägaren
                av kokboken kan koppla eller ändra OurGroceries.
              </p>
            ) : null}

            {isOwner &&
              (ogEditOpen ||
                (!ogStatusLoading &&
                  !(ogStatus?.configured && ogStatus.ourgroceriesEnabled))) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setOgError(null);
                    setOgSuccess(null);
                    if (!ogEmailInput.trim() || !ogEmailInput.includes('@')) {
                      setOgError('Ange en giltig e-postadress.');
                      return;
                    }
                    if (!ogPasswordInput) {
                      setOgError('Ange lösenordet till OurGroceries.');
                      return;
                    }
                    setOgSaving(true);
                    void saveOurGroceriesCredentials({
                      householdId: activeHouseholdId,
                      email: ogEmailInput.trim(),
                      password: ogPasswordInput,
                      defaultListName: ogDefaultListInput.trim() || undefined,
                    })
                      .then(async (res) => {
                        setOgPasswordInput('');
                        setOgEditOpen(false);
                        setOgStatus({
                          configured: true,
                          source: 'household',
                          accountLabel: res.accountLabel,
                          defaultListName: res.defaultListName,
                          ourgroceriesEnabled: true,
                        });
                        setOgDefaultListInput(res.defaultListName);
                        setOgSuccess(
                          `Kopplad! Hittade ${res.lists.length} ${res.lists.length === 1 ? 'lista' : 'listor'} i OurGroceries.`
                        );
                        await refreshHouseholds();
                      })
                      .catch((err) =>
                        setOgError(
                          err instanceof Error
                            ? err.message
                            : 'Kunde inte koppla OurGroceries.'
                        )
                      )
                      .finally(() => setOgSaving(false));
                  }}
                  className={`${
                    ogStatus?.configured && ogStatus.ourgroceriesEnabled
                      ? 'mt-3 border-t border-[var(--line)] pt-3'
                      : ''
                  } space-y-2.5`}
                >
                  <p className="text-[13px] leading-relaxed text-[var(--muted)]">
                    Koppla {activeHousehold.name}s OurGroceries-konto för att
                    skicka inköpslistan direkt. Lösenordet krypteras på servern
                    och visas aldrig i klartext igen.
                  </p>
                  <input
                    type="email"
                    autoComplete="off"
                    value={ogEmailInput}
                    onChange={(e) => setOgEmailInput(e.target.value)}
                    placeholder="E-postadress till OurGroceries"
                    className="h-11 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                  />
                  <div className="relative">
                    <input
                      type={ogShowPassword ? 'text' : 'password'}
                      autoComplete="off"
                      value={ogPasswordInput}
                      onChange={(e) => setOgPasswordInput(e.target.value)}
                      placeholder="Lösenord till OurGroceries"
                      className="h-11 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] pr-11 pl-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                    />
                    <button
                      type="button"
                      onClick={() => setOgShowPassword((prev) => !prev)}
                      aria-label={
                        ogShowPassword ? 'Dölj lösenord' : 'Visa lösenord'
                      }
                      className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)]"
                    >
                      {ogShowPassword ? (
                        <EyeOff size={16} />
                      ) : (
                        <Eye size={16} />
                      )}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={ogDefaultListInput}
                    onChange={(e) => setOgDefaultListInput(e.target.value)}
                    placeholder="Standardlista (valfritt, t.ex. Handla)"
                    className="h-11 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={ogSaving}
                      className="h-10 rounded-full bg-[var(--acc)] px-5 text-[14px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
                    >
                      {ogSaving ? 'Testar & sparar...' : 'Testa & spara'}
                    </button>
                    {ogEditOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          setOgEditOpen(false);
                          setOgPasswordInput('');
                          setOgError(null);
                        }}
                        className="h-10 rounded-full border border-[var(--line2)] px-4 text-[14px] font-semibold text-[var(--ink)]"
                      >
                        Avbryt
                      </button>
                    )}
                  </div>
                </form>
              )}

            {ogError && (
              <div
                role="alert"
                className="mt-3 rounded-2xl bg-[var(--warn-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--warn-text)]"
              >
                {ogError}
              </div>
            )}

            {ogSuccess && (
              <div className="mt-3 rounded-2xl bg-[var(--herb-soft)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--herb-text)]">
                {ogSuccess}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="mt-6">
        <div className="mb-2 text-[14px] font-bold text-[var(--ink)]">
          Data & säkerhetskopia
        </div>
        <div className="linne-shadow overflow-hidden rounded-[22px] bg-[var(--surface)]">
          <button
            type="button"
            onClick={handleExport}
            className="flex h-14 w-full items-center gap-2.5 px-4 text-left text-[16px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)]"
          >
            {exported ? (
              <Check size={18} className="text-[var(--herb)]" />
            ) : (
              <Download size={18} className="text-[var(--acc)]" />
            )}
            <span>
              {exported
                ? 'Säkerhetskopia nedladdad!'
                : 'Exportera alla recept (JSON)'}
            </span>
          </button>

          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleBackupFilePicked(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="flex h-14 w-full items-center gap-2.5 border-t border-[var(--line)] px-4 text-left text-[16px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)]"
          >
            {importedBackupCount !== null ? (
              <Check size={18} className="text-[var(--herb)]" />
            ) : (
              <Upload size={18} className="text-[var(--acc)]" />
            )}
            <span>
              {importedBackupCount !== null
                ? `Importerade ${importedBackupCount} nya recept!`
                : 'Importera säkerhetskopia (JSON)'}
            </span>
          </button>

          {backupError && (
            <div
              role="alert"
              className="mx-4 mb-3 rounded-2xl bg-[var(--warn-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--warn-text)]"
            >
              {backupError}
            </div>
          )}

          {backupPreview && (
            <div className="mx-4 mb-3 rounded-2xl bg-[var(--bg)] p-3.5 text-[13px]">
              <p className="font-semibold text-[var(--ink)]">
                Hittade {backupPreview.totalCount} recept:{' '}
                {backupPreview.newDrafts.length} nya,{' '}
                {backupPreview.duplicateTitles.length} finns redan.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={importingBackup || backupPreview.newDrafts.length === 0}
                  onClick={() => void handleConfirmBackupImport()}
                  className="inline-flex h-9 items-center rounded-full bg-[var(--acc)] px-4 text-[13px] font-semibold text-[var(--acc-ink)] disabled:opacity-50"
                >
                  {importingBackup
                    ? 'Importerar...'
                    : `Importera ${backupPreview.newDrafts.length} nya recept`}
                </button>
                <button
                  type="button"
                  disabled={importingBackup}
                  onClick={() => setBackupPreview(null)}
                  className="inline-flex h-9 items-center rounded-full border border-[var(--line2)] px-4 text-[13px] font-semibold text-[var(--ink)]"
                >
                  Avbryt
                </button>
              </div>
            </div>
          )}

          {aiUsage && (
            <div className="border-t border-[var(--line)] px-4 py-3 text-[13px] text-[var(--muted)]">
              Importer & översättningar denna månad:{' '}
              <strong className="text-[var(--ink)]">{aiUsage.totalImports} st</strong>{' '}
              ({aiUsage.aiCalls}
              {activeHousehold?.settings.ai_monthly_limit
                ? ` / ${activeHousehold.settings.ai_monthly_limit}`
                : ''}{' '}
              med AI · ca{' '}
              {aiUsage.estimatedCostSek.toFixed(2).replace('.', ',')} kr)
            </div>
          )}
        </div>
      </section>

      <section className="mt-5">
        <div className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[var(--ink)]">
          <Smartphone size={15} className="text-[var(--muted)]" />
          <span>App på hemskärmen</span>
        </div>
        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
          {installedApp ? (
            <p className="text-[14px] font-medium text-[var(--herb-text)]">
              Baards recept är installerad som app på den här enheten.
            </p>
          ) : installPrompt ? (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[15px] font-semibold text-[var(--acc-ink)]"
            >
              <Smartphone size={16} />
              Installera Baards recept som app
            </button>
          ) : (
            <p className="text-[14px] leading-relaxed text-[var(--muted)]">
              <strong>iPhone/iPad:</strong> Öppna i Safari → tryck på Dela-knappen →{' '}
              <em>Lägg till på hemskärmen</em>.
              <br />
              <strong>Android:</strong> Öppna i Chrome → menyn ⋮ →{' '}
              <em>Lägg till på startskärmen</em>.
            </p>
          )}
        </div>
      </section>

      {isSuperAdmin && isLiveSupabase && (
        <section className="mt-6">
          <div className="mb-2 text-[14px] font-bold text-[var(--ink)]">
            Administration
          </div>
          <Link
            to="/admin"
            className="linne-shadow flex items-center gap-3 rounded-[22px] bg-[var(--surface)] p-4 transition-colors hover:bg-[var(--surface2)]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--acc-soft)] text-[var(--acc-text)]">
              <ShieldCheck size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[16px] font-semibold text-[var(--ink)]">
                Systemadmin
              </div>
              <div className="text-[13px] text-[var(--muted)]">
                Hantera användare, kokböcker, inbjudningar & AI-gränser
              </div>
            </div>
          </Link>
        </section>
      )}

      <section className="mt-6">
        <div className="mb-2 text-[14px] font-bold text-[var(--ink)]">Konto</div>
        <div className="linne-shadow overflow-hidden rounded-[22px] bg-[var(--surface)]">
          <div className="border-b border-[var(--line)] px-4 py-3.5">
            <div className="text-[15px] font-semibold text-[var(--ink)]">
              {member?.name} ({member?.email})
            </div>
            <div className="mt-0.5 text-[13px] text-[var(--muted)]">
              {isLiveSupabase
                ? 'Ansluten till Supabase EU (Stockholm)'
                : 'Lokalt förhandsvisningsläge (ingen .env ännu)'}
            </div>
          </div>

          {isLiveSupabase && (
            <div className="border-b border-[var(--line)]">
              <button
                type="button"
                onClick={() => {
                  setChangePwOpen((prev) => !prev);
                  setPwError(null);
                  setPwSaved(false);
                }}
                className="flex h-14 w-full items-center gap-2.5 px-4 text-left text-[16px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)]"
              >
                <KeyRound size={18} className="text-[var(--acc)]" />
                Byt lösenord
              </button>

              {changePwOpen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setPwError(null);
                    setPwSaved(false);
                    if (newPassword.length < 6) {
                      setPwError('Lösenordet måste vara minst 6 tecken.');
                      return;
                    }
                    if (newPassword !== confirmNewPassword) {
                      setPwError('Lösenorden stämmer inte överens.');
                      return;
                    }
                    setSavingPw(true);
                    void updatePassword(newPassword)
                      .then((res) => {
                        if (!res.ok) {
                          setPwError(res.error || 'Kunde inte byta lösenord.');
                          return;
                        }
                        setPwSaved(true);
                        setNewPassword('');
                        setConfirmNewPassword('');
                      })
                      .finally(() => setSavingPw(false));
                  }}
                  className="space-y-2.5 px-4 pb-4"
                >
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder="Nytt lösenord (minst 6 tecken)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder="Bekräfta nytt lösenord"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                  />
                  {pwError && (
                    <p className="text-[13px] font-medium text-[var(--warn-text)]">
                      {pwError}
                    </p>
                  )}
                  {pwSaved && (
                    <p className="text-[13px] font-semibold text-[var(--herb-text)]">
                      Lösenordet är uppdaterat!
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={savingPw}
                    className="h-10 rounded-full bg-[var(--acc)] px-5 text-[14px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
                  >
                    {savingPw ? 'Sparar...' : 'Spara lösenord'}
                  </button>
                </form>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void signOut()}
            className="flex h-14 w-full items-center gap-2.5 px-4 text-left text-[16px] font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--surface2)]"
          >
            <LogOut size={18} />
            Logga ut
          </button>
        </div>
      </section>

      <p className="mt-7 text-center text-[13px] text-[var(--muted)]">
        Baards recept · v1.0
      </p>
    </div>
  );
}
