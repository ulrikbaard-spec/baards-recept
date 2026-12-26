import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  Copy,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { HouseholdSwitcher } from '@/components/HouseholdSwitcher';
import { FAMILY_NAME } from '@/config/family';
import { useHouseholds } from '@/hooks/useHouseholds';
import { DEFAULT_HOUSEHOLD_ID } from '@/lib/householdSettings';
import { useShoppingList } from '@/hooks/useShoppingList';
import {
  buildOurGroceriesPayloadItems,
  DEFAULT_OURGROCERIES_LIST_NAME,
  resolveTargetOurGroceriesList,
  type OurGroceriesList,
} from '@/lib/ourGroceries';
import {
  formatOurGroceriesText,
  formatShoppingItemAmount,
} from '@/lib/shoppingMerge';
import {
  fetchOurGroceriesLists,
  sendToOurGroceries,
} from '@/services/ourGroceries';
import { isSupabaseConfigured } from '@/services/supabase';

const LOCAL_OG_LIST_KEY = 'baards_ourgroceries_list_v1';
const LOCAL_OG_CLEAR_KEY = 'baards_ourgroceries_clear_after_send_v1';

function readStoredClearAfterSend(): boolean {
  try {
    return window.localStorage.getItem(LOCAL_OG_CLEAR_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveStoredClearAfterSend(val: boolean): void {
  try {
    window.localStorage.setItem(LOCAL_OG_CLEAR_KEY, String(val));
  } catch {
    // Ignorera lagringsfel
  }
}

function ogListStorageKey(householdId: string | null): string {
  return householdId
    ? `baards_ourgroceries_list_v2_${householdId}`
    : LOCAL_OG_LIST_KEY;
}

function readStoredOgListName(householdId: string | null): string {
  try {
    const val = window.localStorage.getItem(ogListStorageKey(householdId));
    if (val && val.trim()) return val.trim();
    if (householdId === DEFAULT_HOUSEHOLD_ID) {
      const legacy = window.localStorage.getItem(LOCAL_OG_LIST_KEY);
      if (legacy && legacy.trim()) return legacy.trim();
      return DEFAULT_OURGROCERIES_LIST_NAME;
    }
    return '';
  } catch {
    return householdId === DEFAULT_HOUSEHOLD_ID
      ? DEFAULT_OURGROCERIES_LIST_NAME
      : '';
  }
}

function saveStoredOgListName(householdId: string | null, name: string): void {
  try {
    window.localStorage.setItem(ogListStorageKey(householdId), name);
  } catch {
    // Ignorera lagringsfel
  }
}

export function GroceryPage() {
  const {
    activeHousehold,
    activeHouseholdId,
    activeAisles,
    ourGroceriesEnabled,
    isOwner,
    getMemberByEmail,
  } = useHouseholds();
  const {
    items,
    loading,
    error,
    realtimeStatus,
    addQuickItem,
    toggleItem,
    removeItem,
    removeShoppingItemsByIds,
    clearChecked,
    removeRecipeFromList,
  } = useShoppingList();

  const [quickAdd, setQuickAdd] = useState('');
  const [adding, setAdding] = useState(false);
  const [showChecked, setShowChecked] = useState(true);
  const [copiedCount, setCopiedCount] = useState<number | null>(null);

  const [ogLists, setOgLists] = useState<OurGroceriesList[]>([]);
  const [ogConfigured, setOgConfigured] = useState<boolean | null>(null);
  const [ogLoadingLists, setOgLoadingLists] = useState(false);
  const [selectedListName, setSelectedListName] = useState<string>(() =>
    readStoredOgListName(activeHouseholdId)
  );
  const [ogSending, setOgSending] = useState(false);
  const [clearAfterSend, setClearAfterSend] = useState<boolean>(() =>
    readStoredClearAfterSend()
  );
  const [ogSentInfo, setOgSentInfo] = useState<{
    addedCount: number;
    categorizedCount: number;
    listName: string;
    sentIds: string[];
    autoCleared: boolean;
  } | null>(null);
  const [ogError, setOgError] = useState<string | null>(null);

  const loadOgLists = useCallback(async (explicit = false) => {
    if (!isSupabaseConfigured || !ourGroceriesEnabled) {
      setOgConfigured(false);
      return;
    }
    setOgLoadingLists(true);
    if (explicit) setOgError(null);
    try {
      const res = await fetchOurGroceriesLists(activeHouseholdId);
      setOgConfigured(res.configured);
      setOgLists(res.lists);
      if (res.lists.length > 0) {
        const stored = readStoredOgListName(activeHouseholdId);
        const preferred =
          activeHousehold?.settings.ourgroceries_default_list || stored || '';
        const resolved = preferred
          ? resolveTargetOurGroceriesList(res.lists, preferred)
          : res.lists[0];
        if (resolved) {
          setSelectedListName(resolved.name);
          saveStoredOgListName(activeHouseholdId, resolved.name);
        }
      }
      if (explicit && res.error) {
        setOgError(res.error);
      }
    } catch (err) {
      if (explicit) {
        setOgError(
          err instanceof Error
            ? err.message
            : 'Kunde inte hämta listor från OurGroceries.'
        );
      }
    } finally {
      setOgLoadingLists(false);
    }
  }, [
    activeHousehold?.settings.ourgroceries_default_list,
    activeHouseholdId,
    ourGroceriesEnabled,
  ]);

  useEffect(() => {
    setSelectedListName(
      activeHousehold?.settings.ourgroceries_default_list ||
        readStoredOgListName(activeHouseholdId)
    );
    setOgLists([]);
  }, [activeHousehold?.settings.ourgroceries_default_list, activeHouseholdId]);

  useEffect(() => {
    if (ourGroceriesEnabled) {
      void loadOgLists(false);
    }
  }, [loadOgLists, ourGroceriesEnabled]);

  const unchecked = useMemo(() => items.filter((i) => !i.checked), [items]);
  const checked = useMemo(() => items.filter((i) => i.checked), [items]);

  const displayAisles = useMemo(() => {
    const known = new Set(activeAisles);
    const extras: string[] = [];
    for (const item of unchecked) {
      if (!known.has(item.aisle)) {
        known.add(item.aisle);
        extras.push(item.aisle);
      }
    }
    return [...activeAisles, ...extras];
  }, [activeAisles, unchecked]);

  const activeRecipes = useMemo(() => {
    const map = new Map<string, { id: string; title: string; count: number }>();
    for (const item of unchecked) {
      if (!item.recipe_id || !item.recipe_title) continue;
      const existing = map.get(item.recipe_id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.recipe_id, {
          id: item.recipe_id,
          title: item.recipe_title,
          count: 1,
        });
      }
    }
    return [...map.values()];
  }, [unchecked]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAdd.trim()) return;
    setAdding(true);
    try {
      await addQuickItem(quickAdd);
      setQuickAdd('');
    } finally {
      setAdding(false);
    }
  };

  const copyForOurGroceries = async () => {
    const text = formatOurGroceriesText(items, activeAisles);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCount(unchecked.length);
      setTimeout(() => setCopiedCount(null), 2400);
    } catch {
      // Ignorera om urklipp blockeras
    }
  };

  const handleShare = async () => {
    const text = formatOurGroceriesText(items, activeAisles);
    if (!text) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${activeHousehold?.name ?? FAMILY_NAME} – Inköpslista`,
          text,
        });
        return;
      } catch {
        // Fall tillbaka till urklipp om delning avbryts
      }
    }
    await copyForOurGroceries();
  };

  const handleSendToOurGroceries = async () => {
    const payloadItems = buildOurGroceriesPayloadItems(items);
    if (payloadItems.length === 0) return;
    const sentIds = unchecked.map((it) => it.id);

    setOgSending(true);
    setOgError(null);
    setOgSentInfo(null);

    try {
      const matched = resolveTargetOurGroceriesList(ogLists, selectedListName);
      const res = await sendToOurGroceries({
        items: payloadItems,
        householdId: activeHouseholdId,
        listId:
          matched?.name.toLowerCase() === selectedListName.trim().toLowerCase()
            ? matched.id
            : undefined,
        listName: selectedListName || undefined,
      });
      setOgConfigured(true);
      if (res.lists.length > 0) setOgLists(res.lists);
      setSelectedListName(res.listName);
      saveStoredOgListName(activeHouseholdId, res.listName);

      if (clearAfterSend && sentIds.length > 0) {
        await removeShoppingItemsByIds(sentIds);
      }

      setOgSentInfo({
        addedCount: res.addedCount,
        categorizedCount: res.categorizedCount,
        listName: res.listName,
        sentIds,
        autoCleared: clearAfterSend,
      });
      setTimeout(() => setOgSentInfo(null), clearAfterSend ? 5000 : 8000);
    } catch (err) {
      setOgError(
        err instanceof Error
          ? err.message
          : 'Kunde inte skicka till OurGroceries.'
      );
    } finally {
      setOgSending(false);
    }
  };

  const handleSelectListChange = (nextName: string) => {
    setSelectedListName(nextName);
    saveStoredOgListName(activeHouseholdId, nextName);
  };

  return (
    <div className="pt-10 pb-6">
      <header className="px-5">
        <HouseholdSwitcher />
        <h1 className="font-serif-editorial text-[36px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
          Inköpslista
        </h1>
        <div className="mt-2 flex items-center gap-2 text-[14px] font-semibold text-[var(--herb-text)]">
          <span className="relative flex h-2.5 w-2.5">
            {realtimeStatus === 'connected' && (
              <span className="absolute inset-0 animate-ping rounded-full bg-[var(--herb)] opacity-60" />
            )}
            <span className="relative h-2.5 w-2.5 rounded-full bg-[var(--herb)]" />
          </span>
          <span>
            {realtimeStatus === 'connected'
              ? 'Synkas i realtid mellan era mobiler'
              : realtimeStatus === 'connecting'
                ? 'Ansluter realtidssynk...'
                : 'Lokalt läge'}
          </span>
        </div>
      </header>

      {activeRecipes.length > 0 && (
        <section className="mt-4">
          <div className="px-5 pb-1.5 text-[12px] font-bold tracking-[0.08em] text-[var(--muted)] uppercase">
            Recept i listan
          </div>
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-5 pb-1">
            {activeRecipes.map((rec) => (
              <div
                key={rec.id}
                className="linne-shadow flex shrink-0 items-center gap-2 rounded-2xl bg-[var(--surface)] py-2 pr-2 pl-3 text-[13px]"
              >
                <Link
                  to={`/recept/${rec.id}`}
                  className="max-w-[180px] truncate font-semibold text-[var(--ink)] hover:underline"
                >
                  {rec.title}
                </Link>
                <button
                  type="button"
                  onClick={() => void removeRecipeFromList(rec.id)}
                  aria-label={`Ta bort varor från ${rec.title}`}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--danger)]"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <form onSubmit={(e) => void handleAdd(e)} className="mt-4 flex gap-2 px-5">
        <input
          type="text"
          value={quickAdd}
          onChange={(e) => setQuickAdd(e.target.value)}
          placeholder="Lägg till vara, t.ex. 2 dl mjölk..."
          className="linne-shadow h-[50px] min-w-0 flex-1 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
        />
        <button
          type="submit"
          disabled={adding}
          className="flex h-[50px] shrink-0 items-center gap-1.5 rounded-2xl bg-[var(--ink)] px-4 text-[15px] font-semibold text-[var(--bg)] disabled:opacity-60"
        >
          <Plus size={17} />
          Lägg till
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mx-5 mt-3 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
        >
          {error}
        </div>
      )}

      {!loading && unchecked.length === 0 && checked.length === 0 && (
        <div className="mx-5 mt-6 rounded-[22px] border-[1.5px] border-dashed border-[var(--line2)] px-5 py-8 text-center">
          <div className="font-serif-editorial text-[24px] text-[var(--ink)]">
            Inköpslistan är tom
          </div>
          <p className="mt-1.5 text-[15px] text-[var(--muted)]">
            Lägg till varor ovan eller tryck ”Lägg till i inköpslista” inne på valfritt recept.
          </p>
          <Link
            to="/"
            className="mt-4 inline-flex h-11 items-center rounded-full bg-[var(--acc)] px-5 text-[15px] font-semibold text-[var(--acc-ink)]"
          >
            Bläddra bland recept
          </Link>
        </div>
      )}

      {displayAisles.map((aisle) => {
        const aisleItems = unchecked.filter((i) => i.aisle === aisle);
        if (aisleItems.length === 0) return null;

        return (
          <section key={aisle} className="mt-5 px-5">
            <h2 className="pb-1 text-[13px] font-bold tracking-[0.06em] text-[var(--acc-text)] uppercase">
              {aisle}
            </h2>
            <div className="linne-shadow rounded-[18px] bg-[var(--surface)] pr-2 pl-1">
              {aisleItems.map((item) => {
                const amtText = formatShoppingItemAmount(item.quantity, item.unit);
                return (
                  <div
                    key={item.id}
                    className="flex min-h-[54px] items-center gap-1 border-b border-[var(--line)] last:border-b-0"
                  >
                    <button
                      type="button"
                      onClick={() => void toggleItem(item.id)}
                      aria-label={`Bocka av ${item.item}`}
                      className="flex h-12 w-11 shrink-0 items-center justify-center"
                    >
                      <span className="h-6 w-6 rounded-lg border-2 border-[var(--line2)] transition-colors hover:border-[var(--acc)]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleItem(item.id)}
                      className="min-w-0 flex-1 py-2.5 text-left"
                    >
                      <span className="text-[17px] text-[var(--ink)]">
                        {amtText && <strong className="mr-1.5">{amtText}</strong>}
                        {item.item}
                      </span>
                      {item.recipe_title && (
                        <span className="mt-0.5 block truncate text-[12px] text-[var(--muted)]">
                          {item.recipe_title}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void removeItem(item.id)}
                      aria-label={`Ta bort ${item.item}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--danger)]"
                    >
                      <X size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {checked.length > 0 && (
        <section className="mt-5 px-5">
          <button
            type="button"
            onClick={() => setShowChecked((prev) => !prev)}
            className="flex h-11 w-full items-center justify-between text-[15px] font-bold text-[var(--muted)]"
          >
            <span>Avbockade varor ({checked.length})</span>
            <ChevronDown
              size={18}
              className={`transition-transform ${showChecked ? 'rotate-180' : ''}`}
            />
          </button>

          {showChecked && (
            <div className="rounded-[18px] bg-[var(--surface)] pr-3 pl-1 opacity-80">
              {checked.map((item) => {
                const amtText = formatShoppingItemAmount(item.quantity, item.unit);
                const checkedBy = item.checked_by_email
                  ? getMemberByEmail(item.checked_by_email)?.name
                  : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void toggleItem(item.id)}
                    className="flex min-h-[50px] w-full items-center gap-1 border-b border-[var(--line)] text-left last:border-b-0"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--acc)] text-[var(--acc-ink)]">
                        <Check size={15} strokeWidth={3} />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1 text-[16px] text-[var(--muted)] line-through">
                      {amtText && <span className="mr-1.5">{amtText}</span>}
                      {item.item}
                    </span>
                    {checkedBy && (
                      <span className="ml-2 shrink-0 text-[12px] font-bold text-[var(--herb-text)]">
                        {checkedBy}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {(unchecked.length > 0 || checked.length > 0) && (
        <div className="mx-5 mt-6 rounded-[20px] bg-[var(--surface2)] p-4">
          {ourGroceriesEnabled && (
            <>
              <div className="flex items-center justify-between gap-2 pb-3">
                <label
                  htmlFor="og-list-select"
                  className="text-[13px] font-bold text-[var(--ink)]"
                >
                  Lista i OurGroceries:
                </label>

                <div className="flex items-center gap-1.5">
                  {ogLists.length > 0 ? (
                    <div className="relative">
                      <select
                        id="og-list-select"
                        value={selectedListName}
                        onChange={(e) => handleSelectListChange(e.target.value)}
                        className="h-9 appearance-none rounded-full border border-[var(--line2)] bg-[var(--surface)] pr-8 pl-3.5 text-[13px] font-semibold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                      >
                        {ogLists.map((list) => (
                          <option key={list.id} value={list.name}>
                            {list.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={14}
                        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--muted)]"
                      />
                    </div>
                  ) : (
                    <span className="inline-flex h-9 items-center rounded-full border border-[var(--line2)] bg-[var(--surface)] px-3.5 text-[13px] font-semibold text-[var(--ink)]">
                      {selectedListName || 'Välj lista'}
                    </span>
                  )}

                  {isSupabaseConfigured && (
                    <button
                      type="button"
                      disabled={ogLoadingLists}
                      onClick={() => void loadOgLists(true)}
                      aria-label="Uppdatera listor från OurGroceries"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line2)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-50"
                    >
                      <RefreshCw
                        size={14}
                        className={ogLoadingLists ? 'animate-spin' : ''}
                      />
                    </button>
                  )}
                </div>
              </div>

              {ogSentInfo ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--herb-soft)] px-4 py-3 text-[14px] font-semibold text-[var(--herb-text)]">
                  <span className="inline-flex items-center gap-2">
                    <Check size={17} strokeWidth={2.6} />
                    <span>
                      {ogSentInfo.addedCount} varor skickades till{' '}
                      {ogSentInfo.listName}
                      {ogSentInfo.categorizedCount > 0
                        ? ` (kategoriserade i ${ogSentInfo.categorizedCount} st)`
                        : ''}
                      {ogSentInfo.autoCleared ? ' · listan rensad' : '!'}
                    </span>
                  </span>

                  {!ogSentInfo.autoCleared && ogSentInfo.sentIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const ids = ogSentInfo.sentIds;
                        void removeShoppingItemsByIds(ids).then(() =>
                          setOgSentInfo((prev) =>
                            prev ? { ...prev, autoCleared: true, sentIds: [] } : null
                          )
                        );
                      }}
                      className="shrink-0 underline underline-offset-4"
                    >
                      Rensa skickade varor
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={unchecked.length === 0 || ogSending}
                  onClick={() => void handleSendToOurGroceries()}
                  className="flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[16px] font-semibold text-[var(--acc-ink)] transition-opacity disabled:opacity-50"
                >
                  <Send size={17} />
                  {ogSending
                    ? selectedListName
                      ? `Skickar till ${selectedListName}...`
                      : 'Skickar till OurGroceries...'
                    : selectedListName
                      ? `Skicka till OurGroceries (${selectedListName})`
                      : 'Skicka till OurGroceries'}
                </button>
              )}

              <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={clearAfterSend}
                  onChange={(e) => {
                    setClearAfterSend(e.target.checked);
                    saveStoredClearAfterSend(e.target.checked);
                  }}
                  className="h-4 w-4 rounded accent-[var(--acc)]"
                />
                <span>Rensa varor här automatiskt efter utskick</span>
              </label>

              {ogError && (
                <div
                  role="alert"
                  className="mt-3 rounded-2xl bg-[var(--warn-soft)] px-3.5 py-2.5 text-[13px] leading-relaxed font-medium text-[var(--warn-text)]"
                >
                  {ogError}
                </div>
              )}

              {ogConfigured === false && !ogError && (
                <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--muted)]">
                  OurGroceries är inte kopplat än.{' '}
                  <Link
                    to="/mer"
                    className="font-semibold text-[var(--acc-text)] underline underline-offset-2"
                  >
                    Koppla ditt konto under Mer →
                  </Link>
                </p>
              )}
            </>
          )}

          <div className={`${ourGroceriesEnabled ? 'mt-3' : ''} grid grid-cols-3 gap-2`}>
            <button
              type="button"
              disabled={unchecked.length === 0}
              onClick={() => void copyForOurGroceries()}
              className="flex h-11 items-center justify-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-2 text-[13px] font-semibold text-[var(--ink)] disabled:opacity-50"
            >
              <Copy size={14} />
              {copiedCount !== null ? `Kopierat!` : 'Kopiera'}
            </button>
            <button
              type="button"
              disabled={unchecked.length === 0}
              onClick={() => void handleShare()}
              className="flex h-11 items-center justify-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-2 text-[13px] font-semibold text-[var(--ink)] disabled:opacity-50"
            >
              <Share2 size={14} />
              Dela
            </button>
            <button
              type="button"
              disabled={checked.length === 0}
              onClick={() => void clearChecked()}
              className="flex h-11 items-center justify-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-2 text-[13px] font-semibold text-[var(--ink)] disabled:opacity-50"
            >
              <Trash2 size={14} />
              Rensa
            </button>
          </div>

          {!ourGroceriesEnabled && isSupabaseConfigured && isOwner && (
            <p className="mt-3 text-center text-[12px] text-[var(--muted)]">
              Skicka direkt till OurGroceries?{' '}
              <Link
                to="/mer"
                className="font-semibold text-[var(--acc-text)] underline underline-offset-2"
              >
                Koppla konto under Mer →
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
