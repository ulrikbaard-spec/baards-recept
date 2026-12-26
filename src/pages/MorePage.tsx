import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, KeyRound, LogOut, Plus, Smartphone, Upload, Users, X } from 'lucide-react';
import { ALLOWED_MEMBERS, FAMILY_NAME } from '@/config/family';
import { useAuth } from '@/hooks/useAuth';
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
  DEFAULT_PANTRY_STAPLES,
  readPantryStaples,
  savePantryStaples,
} from '@/lib/pantry';
import { fetchMonthlyAiUsage, type MonthlyAiUsage } from '@/services/aiUsage';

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

export function MorePage() {
  const { member, isLiveSupabase, updatePassword, signOut } = useAuth();
  const { units, theme, setUnits, setTheme } = usePreferences();
  const { recipes, metaMap, addRecipe } = useRecipes();
  const { items: shoppingItems, uncheckedCount } = useShoppingList();

  const [exported, setExported] = useState(false);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [backupPreview, setBackupPreview] = useState<ParsedBackupPreview | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [importingBackup, setImportingBackup] = useState(false);
  const [importedBackupCount, setImportedBackupCount] = useState<number | null>(null);
  const [pantryStaples, setPantryStaples] = useState<string[]>(() =>
    readPantryStaples()
  );
  const [newStapleText, setNewStapleText] = useState('');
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
    void fetchMonthlyAiUsage().then(setAiUsage);
  }, []);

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

  const totalCooked = Object.values(metaMap).reduce(
    (sum, m) => sum + m.cookCount,
    0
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

      <section className="mt-6">
        <div className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[var(--ink)]">
          <Users size={16} className="text-[var(--muted)]" />
          <span>{FAMILY_NAME}</span>
        </div>
        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] px-4 py-1">
          {ALLOWED_MEMBERS.map((m) => {
            const isCurrent = m.email === member?.email;
            return (
              <div
                key={m.email}
                className="flex min-h-[60px] items-center gap-3 border-b border-[var(--line)] last:border-b-0"
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-bold text-[#2A211B]"
                  style={{ backgroundColor: m.avatarBg }}
                >
                  {m.initial}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[16px] font-semibold text-[var(--ink)]">{m.name}</div>
                  <div className="truncate text-[13px] text-[var(--muted)]">{m.email}</div>
                </div>
                {isCurrent && (
                  <span className="rounded-full bg-[var(--herb-soft)] px-2.5 py-1 text-[12px] font-bold text-[var(--herb-text)]">
                    Inloggad
                  </span>
                )}
              </div>
            );
          })}
        </div>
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

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[14px] font-bold text-[var(--ink)]">
            Skafferi / Basvaror
          </span>
          <button
            type="button"
            onClick={() => {
              const reset = savePantryStaples([...DEFAULT_PANTRY_STAPLES]);
              setPantryStaples(reset);
            }}
            className="text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            Återställ standard
          </button>
        </div>
        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
          <p className="text-[13px] leading-relaxed text-[var(--muted)]">
            Dessa varor är automatiskt urkryssade när du skickar recept eller
            veckomenyn till inköpslistan.
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {pantryStaples.map((staple) => (
              <span
                key={staple}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3 text-[13px] font-semibold text-[var(--ink)]"
              >
                {staple}
                <button
                  type="button"
                  aria-label={`Ta bort ${staple}`}
                  onClick={() => {
                    const next = savePantryStaples(
                      pantryStaples.filter((s) => s !== staple)
                    );
                    setPantryStaples(next);
                  }}
                  className="ml-0.5 text-[var(--muted)] hover:text-[var(--danger)]"
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = newStapleText.trim();
              if (!trimmed) return;
              const next = savePantryStaples([...pantryStaples, trimmed]);
              setPantryStaples(next);
              setNewStapleText('');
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
              disabled={!newStapleText.trim()}
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-[var(--ink)] px-3.5 text-[13px] font-semibold text-[var(--bg)] disabled:opacity-40"
            >
              <Plus size={14} />
              Lägg till
            </button>
          </form>
        </div>
      </section>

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
              ({aiUsage.aiCalls} med AI · ca{' '}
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
