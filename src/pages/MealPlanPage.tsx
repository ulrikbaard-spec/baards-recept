import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  ShoppingPickerModal,
  type ShoppingCandidate,
} from '@/components/ShoppingPickerModal';
import { FAMILY_NAME, getFamilyMemberByEmail } from '@/config/family';
import { useAuth } from '@/hooks/useAuth';
import { useMealPlan } from '@/hooks/useMealPlan';
import { useRecipes } from '@/hooks/useRecipes';
import { useShoppingList } from '@/hooks/useShoppingList';
import {
  formatWeekRangeSv,
  getIsoWeekNumber,
  getMondayOfWeek,
  getRecipeTotalMinutes,
  getWeekDays,
  pickDinnerSuggestions,
  summarizeWeekWishes,
} from '@/lib/mealPlan';
import { isPantryStaple, readPantryStaples } from '@/lib/pantry';
import { formatRatingSv } from '@/lib/recipeMeta';
import {
  formatQuantity,
  getDefaultDisplayServings,
  scaleIngredient,
} from '@/lib/scaling';
import type { DinnerSuggestionMode, MealPlanEntry } from '@/types/mealPlan';
import type { Recipe } from '@/types/recipe';

const SUGGESTION_MODES: ReadonlyArray<{
  value: DinnerSuggestionMode;
  label: string;
}> = [
  { value: 'all', label: 'Alla' },
  { value: 'quick', label: 'Snabbt ≤35 min' },
  { value: 'favorites', label: 'Favoriter 4+ ★' },
  { value: 'not_recent', label: 'Inte på länge' },
  { value: 'untried', label: 'Oprovat' },
];

const SERVING_CHOICES = [2, 4, 6, 8, 10, 12] as const;

function getRecipeInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

type PickerTarget =
  | { kind: 'day'; dayOfWeek: number; dayLabel: string }
  | { kind: 'wish' };

export function MealPlanPage() {
  const { member } = useAuth();
  const { recipes, metaMap } = useRecipes();
  const {
    weekStart,
    entries,
    wishes,
    loading,
    error,
    realtimeStatus,
    goToPrevWeek,
    goToNextWeek,
    goToCurrentWeek,
    addEntry,
    updateServings,
    removeEntry,
    clearCurrentWeek,
    toggleWish,
  } = useMealPlan();
  const { addSelectedShoppingInputs } = useShoppingList();

  const currentUserEmail = member?.email.toLowerCase() ?? '';
  const currentWeekStart = getMondayOfWeek();
  const isCurrentWeek = weekStart === currentWeekStart;
  const isoWeek = getIsoWeekNumber(weekStart);
  const weekRangeLabel = formatWeekRangeSv(weekStart);
  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);

  const recipesById = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes]
  );

  const entriesByDay = useMemo(() => {
    const map = new Map<number, MealPlanEntry[]>();
    for (let i = 0; i < 7; i += 1) map.set(i, []);
    for (const entry of entries) {
      const list = map.get(entry.day_of_week);
      if (list) list.push(entry);
    }
    return map;
  }, [entries]);

  const plannedRecipeEntries = useMemo(() => {
    const list: Array<{ entry: MealPlanEntry; recipe: Recipe }> = [];
    for (const entry of entries) {
      if (!entry.recipe_id) continue;
      const recipe = recipesById.get(entry.recipe_id);
      if (recipe) list.push({ entry, recipe });
    }
    return list;
  }, [entries, recipesById]);

  const plannedRecipeIds = useMemo(
    () => new Set(plannedRecipeEntries.map((item) => item.recipe.id)),
    [plannedRecipeEntries]
  );

  const wishSummaries = useMemo(
    () => summarizeWeekWishes(wishes, recipesById),
    [wishes, recipesById]
  );

  const wishVotesByRecipe = useMemo(() => {
    const map = new Map<string, number>();
    for (const ws of wishSummaries) {
      map.set(ws.recipeId, ws.voteCount);
    }
    return map;
  }, [wishSummaries]);

  const myWishedRecipeIds = useMemo(
    () =>
      new Set(
        wishes
          .filter((w) => w.user_email.toLowerCase() === currentUserEmail)
          .map((w) => w.recipe_id)
      ),
    [wishes, currentUserEmail]
  );

  // Skicka hela veckan till inköpslistan
  const [sendingWeek, setSendingWeek] = useState(false);
  const [weekPickerOpen, setWeekPickerOpen] = useState(false);
  const [weekSentInfo, setWeekSentInfo] = useState<{
    itemCount: number;
    recipeCount: number;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Rensa vecka-bekräftelse
  const [confirmClearWeek, setConfirmClearWeek] = useState(false);
  const [clearingWeek, setClearingWeek] = useState(false);

  // Slumpare: "Vad ska vi äta idag?"
  const [suggestionMode, setSuggestionMode] =
    useState<DinnerSuggestionMode>('all');
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [activeSuggestionDayPickerId, setActiveSuggestionDayPickerId] =
    useState<string | null>(null);
  const [activeWishDayPickerId, setActiveWishDayPickerId] = useState<
    string | null
  >(null);

  const suggestions = useMemo(() => {
    // Referera shuffleSeed så "Slumpa nya" räknar om förslagen
    void shuffleSeed;
    return pickDinnerSuggestions({
      recipes,
      metaMap,
      mode: suggestionMode,
      excludeRecipeIds: plannedRecipeIds,
      count: 3,
    });
  }, [recipes, metaMap, suggestionMode, plannedRecipeIds, shuffleSeed]);

  // Modal för att välja recept eller fritext
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerServings, setPickerServings] = useState<number>(4);
  const [customTitle, setCustomTitle] = useState('');
  const [savingPicker, setSavingPicker] = useState(false);

  useEffect(() => {
    setConfirmClearWeek(false);
    setWeekSentInfo(null);
    setActiveSuggestionDayPickerId(null);
    setActiveWishDayPickerId(null);
  }, [weekStart]);

  const filteredPickerRecipes = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const list = q
      ? recipes.filter(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q) ||
            r.tags.some((t) => t.toLowerCase().includes(q))
        )
      : recipes;

    return [...list].sort((a, b) => {
      const votesA = wishVotesByRecipe.get(a.id) ?? 0;
      const votesB = wishVotesByRecipe.get(b.id) ?? 0;
      if (votesB !== votesA) return votesB - votesA;
      return a.title.localeCompare(b.title, 'sv');
    });
  }, [recipes, pickerQuery, wishVotesByRecipe]);

  const openDayPicker = (dayOfWeek: number, fullName: string) => {
    setPickerQuery('');
    setPickerServings(4);
    setCustomTitle('');
    setActionError(null);
    setPickerTarget({ kind: 'day', dayOfWeek, dayLabel: fullName });
  };

  const openWishPicker = () => {
    setPickerQuery('');
    setActionError(null);
    setPickerTarget({ kind: 'wish' });
  };

  const handleSelectRecipeInModal = async (recipe: Recipe) => {
    if (!pickerTarget) return;
    setSavingPicker(true);
    setActionError(null);
    try {
      if (pickerTarget.kind === 'day') {
        await addEntry({
          day_of_week: pickerTarget.dayOfWeek,
          recipe_id: recipe.id,
          servings: pickerServings,
        });
        setPickerTarget(null);
      } else {
        await toggleWish(recipe.id);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Kunde inte spara valet.'
      );
    } finally {
      setSavingPicker(false);
    }
  };

  const handleAddCustomMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickerTarget || pickerTarget.kind !== 'day') return;
    const trimmed = customTitle.trim();
    if (!trimmed) return;

    setSavingPicker(true);
    setActionError(null);
    try {
      await addEntry({
        day_of_week: pickerTarget.dayOfWeek,
        custom_title: trimmed,
        servings: pickerServings,
      });
      setPickerTarget(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Kunde inte lägga till text.'
      );
    } finally {
      setSavingPicker(false);
    }
  };

  const handleQuickPlanRecipe = async (recipe: Recipe, dayOfWeek: number) => {
    setActionError(null);
    try {
      await addEntry({
        day_of_week: dayOfWeek,
        recipe_id: recipe.id,
        servings: getDefaultDisplayServings(recipe.display_servings),
      });
      setActiveSuggestionDayPickerId(null);
      setActiveWishDayPickerId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Kunde inte planera in receptet.'
      );
    }
  };

  const handleSendWeekToShoppingList = () => {
    if (plannedRecipeEntries.length === 0) return;
    setActionError(null);
    setWeekPickerOpen(true);
  };

  const handleClearWeek = async () => {
    setClearingWeek(true);
    setActionError(null);
    try {
      await clearCurrentWeek();
      setConfirmClearWeek(false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Kunde inte rensa veckan.'
      );
    } finally {
      setClearingWeek(false);
    }
  };

  return (
    <div className="px-5 pt-6 pb-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.06em] text-[var(--muted)] uppercase">
            {FAMILY_NAME}
          </p>
          <h1 className="font-serif-editorial mt-0.5 text-[34px] leading-[1.08] font-medium tracking-[-0.02em] text-[var(--ink)]">
            Veckomeny
          </h1>
        </div>

        <span
          className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${
            realtimeStatus === 'connected'
              ? 'bg-[var(--herb-soft)] text-[var(--herb-text)]'
              : 'bg-[var(--surface2)] text-[var(--muted)]'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              realtimeStatus === 'connected'
                ? 'bg-[var(--herb)]'
                : 'bg-[var(--muted)]'
            }`}
          />
          {realtimeStatus === 'connected'
            ? 'Live'
            : realtimeStatus === 'connecting'
              ? 'Synkar...'
              : 'Lokal'}
        </span>
      </header>

      {/* Veckoväljare */}
      <div className="linne-shadow mt-4 flex items-center justify-between gap-2 rounded-[20px] bg-[var(--surface)] px-3 py-2.5">
        <button
          type="button"
          onClick={goToPrevWeek}
          aria-label="Föregående vecka"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--ink)] transition-colors hover:bg-[var(--line)]"
        >
          <ChevronLeft size={19} />
        </button>

        <div className="text-center">
          <div className="font-serif-editorial text-[20px] leading-tight font-medium text-[var(--ink)]">
            Vecka {isoWeek}
          </div>
          <div className="mt-0.5 flex items-center justify-center gap-2 text-[13px] text-[var(--muted)]">
            <span>{weekRangeLabel}</span>
            {!isCurrentWeek && (
              <button
                type="button"
                onClick={goToCurrentWeek}
                className="rounded-full bg-[var(--acc-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--acc-text)]"
              >
                Denna vecka
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={goToNextWeek}
          aria-label="Nästa vecka"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--ink)] transition-colors hover:bg-[var(--line)]"
        >
          <ChevronRight size={19} />
        </button>
      </div>

      {(error || actionError) && (
        <div
          role="alert"
          className="mt-4 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
        >
          {error ?? actionError}
        </div>
      )}

      {/* Huvud-CTA: Skicka hela veckan till inköpslistan */}
      {plannedRecipeEntries.length > 0 && (
        <div className="mt-4">
          {weekSentInfo ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] bg-[var(--herb-soft)] px-4 py-3.5 text-[14px] font-semibold text-[var(--herb-text)]">
              <span className="inline-flex items-center gap-2">
                <Check size={17} strokeWidth={2.6} />
                {weekSentInfo.itemCount} ingredienser från{' '}
                {weekSentInfo.recipeCount}{' '}
                {weekSentInfo.recipeCount === 1 ? 'recept' : 'recept'} skickade!
              </span>
              <Link to="/inkopslista" className="underline underline-offset-4">
                Visa inköpslista
              </Link>
            </div>
          ) : (
            <button
              type="button"
              disabled={sendingWeek}
              onClick={handleSendWeekToShoppingList}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] px-5 text-[15px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              <ShoppingBag size={18} />
              {sendingWeek
                ? 'Skickar till inköpslistan...'
                : `Skicka hela veckan till inköpslistan (${plannedRecipeEntries.length} ${
                    plannedRecipeEntries.length === 1 ? 'recept' : 'recept'
                  })`}
            </button>
          )}
        </div>
      )}

      {/* Veckans 7 dagar (Mån–Sön) */}
      <section className="mt-5 space-y-2.5" aria-label="Veckans dagar">
        {loading && entries.length === 0 ? (
          <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-6 text-center text-[15px] text-[var(--muted)]">
            Hämtar veckomeny...
          </div>
        ) : (
          weekDays.map((day) => {
            const dayEntries = entriesByDay.get(day.dayOfWeek) ?? [];
            return (
              <div
                key={day.dateIso}
                className={`linne-shadow rounded-[20px] bg-[var(--surface)] p-3.5 transition-colors ${
                  day.isToday ? 'ring-1 ring-[var(--acc)]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[16px] font-bold text-[var(--ink)]">
                      {day.fullName}
                    </span>
                    <span className="text-[13px] text-[var(--muted)]">
                      {day.dayLabel}
                    </span>
                    {day.isToday && (
                      <span className="rounded-full bg-[var(--acc-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--acc-text)]">
                        Idag
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => openDayPicker(day.dayOfWeek, day.fullName)}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3 text-[13px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)]"
                  >
                    <Plus size={14} />
                    Lägg till
                  </button>
                </div>

                {dayEntries.length > 0 && (
                  <div className="mt-2.5 space-y-2 border-t border-dashed border-[var(--line2)] pt-2.5">
                    {dayEntries.map((entry) => {
                      const recipe = entry.recipe_id
                        ? recipesById.get(entry.recipe_id)
                        : undefined;
                      const addedBy = getFamilyMemberByEmail(
                        entry.added_by_email
                      );
                      const title =
                        recipe?.title ?? entry.custom_title ?? 'Borttaget recept';

                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2.5 rounded-2xl bg-[var(--bg)] px-3 py-2"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            {recipe?.image_url ? (
                              <img
                                src={recipe.image_url}
                                alt=""
                                className="h-11 w-11 shrink-0 rounded-xl object-cover"
                              />
                            ) : (
                              <div className="font-serif-editorial flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface2)] text-[14px] font-medium italic text-[var(--muted)]">
                                {getRecipeInitials(title)}
                              </div>
                            )}

                            <div className="min-w-0 flex-1">
                              {recipe ? (
                                <Link
                                  to={`/recept/${recipe.id}`}
                                  className="block truncate text-[15px] font-semibold text-[var(--ink)] hover:underline"
                                >
                                  {title}
                                </Link>
                              ) : (
                                <div className="truncate text-[15px] font-semibold text-[var(--ink)]">
                                  {title}
                                </div>
                              )}
                              <div className="mt-0.5 text-[12px] text-[var(--muted)]">
                                {addedBy ? `Av ${addedBy.name}` : 'Planerad'}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {recipe && (
                              <div className="flex items-center rounded-full bg-[var(--surface)] px-1 py-0.5 text-[12px] font-bold text-[var(--ink)] ring-1 ring-[var(--line2)]">
                                <button
                                  type="button"
                                  aria-label="Minska portioner"
                                  disabled={entry.servings <= 1}
                                  onClick={() =>
                                    void updateServings(
                                      entry.id,
                                      Math.max(1, entry.servings - 1)
                                    )
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-40"
                                >
                                  <Minus size={12} />
                                </button>
                                <span className="min-w-[42px] text-center">
                                  {entry.servings} port
                                </span>
                                <button
                                  type="button"
                                  aria-label="Öka portioner"
                                  disabled={entry.servings >= 20}
                                  onClick={() =>
                                    void updateServings(
                                      entry.id,
                                      Math.min(20, entry.servings + 1)
                                    )
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-40"
                                >
                                  <Plus size={12} />
                                </button>
                              </div>
                            )}

                            <button
                              type="button"
                              aria-label={`Ta bort ${title}`}
                              onClick={() => void removeEntry(entry.id)}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--muted)] transition-colors hover:bg-[var(--surface2)] hover:text-[var(--warn-text)]"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {entries.length > 0 && (
          <div className="flex justify-end pt-1">
            {confirmClearWeek ? (
              <div className="flex items-center gap-2 rounded-full bg-[var(--warn-soft)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--warn-text)]">
                <span>Rensa hela v. {isoWeek}?</span>
                <button
                  type="button"
                  disabled={clearingWeek}
                  onClick={handleClearWeek}
                  className="underline underline-offset-4"
                >
                  {clearingWeek ? 'Rensar...' : 'Ja, rensa'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearWeek(false)}
                  className="text-[var(--muted)]"
                >
                  Avbryt
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearWeek(true)}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--warn-text)]"
              >
                <Trash2 size={14} />
                Rensa vecka {isoWeek}
              </button>
            )}
          </div>
        )}
      </section>

      {/* "Vad ska vi äta idag?"-slumpare */}
      <section className="linne-shadow mt-7 rounded-[24px] bg-[var(--surface)] p-4.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[12px] font-bold tracking-[0.06em] text-[var(--acc-text)] uppercase">
              <Sparkles size={14} />
              Slumpare
            </div>
            <h2 className="font-serif-editorial mt-0.5 text-[24px] leading-tight font-medium text-[var(--ink)]">
              Vad ska vi äta idag?
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShuffleSeed((s) => s + 1)}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--surface2)] px-3.5 text-[13px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--line)]"
          >
            <Shuffle size={15} />
            Slumpa nya
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTION_MODES.map((m) => {
            const active = suggestionMode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => {
                  setSuggestionMode(m.value);
                  setActiveSuggestionDayPickerId(null);
                }}
                className={`h-8 rounded-full px-3 text-[13px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'border border-[var(--line2)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3.5 space-y-2.5">
          {suggestions.length === 0 ? (
            <p className="rounded-2xl bg-[var(--bg)] px-3.5 py-4 text-center text-[14px] text-[var(--muted)]">
              Inga recept matchade just det här filtret ännu. Prova ett annat filter eller spara fler recept!
            </p>
          ) : (
            suggestions.map((recipe) => {
              const totalMin = getRecipeTotalMinutes(recipe);
              const meta = metaMap[recipe.id];
              const isDayPickerOpen = activeSuggestionDayPickerId === recipe.id;

              return (
                <div
                  key={recipe.id}
                  className="rounded-2xl bg-[var(--bg)] p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <Link
                      to={`/recept/${recipe.id}`}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      {recipe.image_url ? (
                        <img
                          src={recipe.image_url}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-xl object-cover"
                        />
                      ) : (
                        <div className="font-serif-editorial flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--surface2)] text-[15px] font-medium italic text-[var(--muted)]">
                          {getRecipeInitials(recipe.title)}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-semibold text-[var(--ink)]">
                          {recipe.title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-[12px] text-[var(--muted)]">
                          <span>{recipe.category}</span>
                          {totalMin !== null && (
                            <span className="inline-flex items-center gap-1">
                              <Clock size={12} />
                              {totalMin} min
                            </span>
                          )}
                          {meta?.averageRating !== null &&
                            meta?.averageRating !== undefined && (
                              <span className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]">
                                <Star
                                  size={12}
                                  className="fill-[var(--acc)] text-[var(--acc)]"
                                />
                                {formatRatingSv(meta.averageRating)}
                              </span>
                            )}
                        </div>
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveSuggestionDayPickerId(
                          isDayPickerOpen ? null : recipe.id
                        )
                      }
                      className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--acc-soft)] px-3 text-[13px] font-bold text-[var(--acc-text)]"
                    >
                      <CalendarPlus size={14} />
                      Lägg på dag
                    </button>
                  </div>

                  {isDayPickerOpen && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-dashed border-[var(--line2)] pt-2.5">
                      {weekDays.map((day) => (
                        <button
                          key={day.dayOfWeek}
                          type="button"
                          onClick={() =>
                            void handleQuickPlanRecipe(recipe, day.dayOfWeek)
                          }
                          className={`h-8 rounded-full px-3 text-[12px] font-semibold transition-colors ${
                            day.isToday
                              ? 'bg-[var(--acc)] text-[var(--acc-ink)]'
                              : 'bg-[var(--surface)] text-[var(--ink)] ring-1 ring-[var(--line2)] hover:bg-[var(--surface2)]'
                          }`}
                        >
                          {day.shortName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Familjens önskelista */}
      <section className="linne-shadow mt-5 rounded-[24px] bg-[var(--surface)] p-4.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[12px] font-bold tracking-[0.06em] text-[var(--herb-text)] uppercase">
              <Heart size={14} />
              Veckans röster
            </div>
            <h2 className="font-serif-editorial mt-0.5 text-[24px] leading-tight font-medium text-[var(--ink)]">
              Familjens önskelista (v. {isoWeek})
            </h2>
          </div>

          <button
            type="button"
            onClick={openWishPicker}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
          >
            <Plus size={15} />
            Önska recept
          </button>
        </div>

        <div className="mt-3.5 space-y-2.5">
          {wishSummaries.length === 0 ? (
            <p className="rounded-2xl bg-[var(--bg)] px-3.5 py-4 text-center text-[14px] text-[var(--muted)]">
              Ingen i familjen har önskat något recept för vecka {isoWeek} ännu.
              Tryck <strong>Önska recept</strong> eller hjärtat på ett recept!
            </p>
          ) : (
            wishSummaries.map((wish) => {
              const iVoted = wish.voterEmails.includes(currentUserEmail);
              const voterNames = wish.voterEmails
                .map((em) => getFamilyMemberByEmail(em)?.name ?? em)
                .join(', ');
              const isDayPickerOpen = activeWishDayPickerId === wish.recipeId;

              return (
                <div
                  key={wish.recipeId}
                  className="rounded-2xl bg-[var(--bg)] p-3"
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void toggleWish(wish.recipeId)}
                        aria-label={
                          iVoted ? 'Ta bort din röst' : 'Rösta på detta recept'
                        }
                        className={`flex h-10 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-bold transition-colors ${
                          iVoted
                            ? 'bg-[var(--acc)] text-[var(--acc-ink)]'
                            : 'bg-[var(--surface)] text-[var(--ink)] ring-1 ring-[var(--line2)]'
                        }`}
                      >
                        <Heart
                          size={14}
                          className={iVoted ? 'fill-current' : ''}
                        />
                        {wish.voteCount}
                      </button>

                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/recept/${wish.recipe.id}`}
                          className="block truncate text-[15px] font-semibold text-[var(--ink)] hover:underline"
                        >
                          {wish.recipe.title}
                        </Link>
                        <div className="truncate text-[12px] text-[var(--muted)]">
                          Önskat av {voterNames}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveWishDayPickerId(
                          isDayPickerOpen ? null : wish.recipeId
                        )
                      }
                      className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--herb-soft)] px-3 text-[13px] font-bold text-[var(--herb-text)]"
                    >
                      <CalendarPlus size={14} />
                      Planera in
                    </button>
                  </div>

                  {isDayPickerOpen && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-dashed border-[var(--line2)] pt-2.5">
                      {weekDays.map((day) => (
                        <button
                          key={day.dayOfWeek}
                          type="button"
                          onClick={() =>
                            void handleQuickPlanRecipe(wish.recipe, day.dayOfWeek)
                          }
                          className={`h-8 rounded-full px-3 text-[12px] font-semibold transition-colors ${
                            day.isToday
                              ? 'bg-[var(--acc)] text-[var(--acc-ink)]'
                              : 'bg-[var(--surface)] text-[var(--ink)] ring-1 ring-[var(--line2)] hover:bg-[var(--surface2)]'
                          }`}
                        >
                          {day.shortName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Modal: Välj recept eller egen text */}
      {pickerTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            pickerTarget.kind === 'day'
              ? `Lägg till mat för ${pickerTarget.dayLabel}`
              : 'Önska ett recept till veckan'
          }
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
        >
          <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-[28px] bg-[var(--bg)] p-5 shadow-2xl sm:rounded-[28px]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[12px] font-semibold text-[var(--muted)] uppercase">
                  Vecka {isoWeek}
                </p>
                <h2 className="font-serif-editorial text-[24px] leading-tight font-medium text-[var(--ink)]">
                  {pickerTarget.kind === 'day'
                    ? pickerTarget.dayLabel
                    : 'Önska recept i veckan'}
                </h2>
              </div>

              <button
                type="button"
                aria-label="Stäng"
                onClick={() => setPickerTarget(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--ink)]"
              >
                <X size={19} />
              </button>
            </div>

            {pickerTarget.kind === 'day' && (
              <>
                <div className="mt-3 space-y-2 rounded-2xl bg-[var(--surface)] px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[var(--ink)]">
                      Portioner
                    </span>
                    <div className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] p-0.5">
                      <button
                        type="button"
                        aria-label="Minska portioner"
                        disabled={pickerServings <= 1}
                        onClick={() =>
                          setPickerServings((prev) => Math.max(1, prev - 1))
                        }
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink)] hover:bg-[var(--surface)] disabled:opacity-35"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="min-w-[2.75rem] text-center text-[13px] font-bold text-[var(--ink)]">
                        {pickerServings} port
                      </span>
                      <button
                        type="button"
                        aria-label="Öka portioner"
                        disabled={pickerServings >= 20}
                        onClick={() =>
                          setPickerServings((prev) => Math.min(20, prev + 1))
                        }
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink)] hover:bg-[var(--surface)] disabled:opacity-35"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SERVING_CHOICES.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setPickerServings(num)}
                        className={`h-8 min-w-9 rounded-full px-2.5 text-[13px] font-bold transition-colors ${
                          pickerServings === num
                            ? 'bg-[var(--acc)] text-[var(--acc-ink)]'
                            : 'bg-[var(--surface2)] text-[var(--ink)]'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={handleAddCustomMeal}
                  className="mt-2.5 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Egen text (t.ex. Rester, Pizza ute)..."
                    className="h-11 flex-1 rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--acc)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingPicker || !customTitle.trim()}
                    className="h-11 shrink-0 rounded-2xl bg-[var(--ink)] px-4 text-[13px] font-semibold text-[var(--bg)] disabled:opacity-40"
                  >
                    Lägg till text
                  </button>
                </form>
              </>
            )}

            <div className="relative mt-3">
              <Search
                size={16}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                type="search"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Sök bland familjens recept..."
                className="h-11 w-full rounded-full border border-[var(--line2)] bg-[var(--surface)] pr-4 pl-10 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--acc)] focus:outline-none"
              />
            </div>

            <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
              {filteredPickerRecipes.length === 0 ? (
                <div className="py-8 text-center text-[14px] text-[var(--muted)]">
                  Inga recept matchade sökningen.
                </div>
              ) : (
                filteredPickerRecipes.map((recipe) => {
                  const votes = wishVotesByRecipe.get(recipe.id) ?? 0;
                  const wishedByMe = myWishedRecipeIds.has(recipe.id);
                  const totalMin = getRecipeTotalMinutes(recipe);

                  return (
                    <button
                      key={recipe.id}
                      type="button"
                      disabled={savingPicker}
                      onClick={() => void handleSelectRecipeInModal(recipe)}
                      className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[var(--surface)] p-2.5 text-left transition-colors hover:bg-[var(--surface2)] disabled:opacity-60"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {recipe.image_url ? (
                          <img
                            src={recipe.image_url}
                            alt=""
                            className="h-11 w-11 shrink-0 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="font-serif-editorial flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface2)] text-[14px] font-medium italic text-[var(--muted)]">
                            {getRecipeInitials(recipe.title)}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-semibold text-[var(--ink)]">
                            {recipe.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[12px] text-[var(--muted)]">
                            <span>{recipe.category}</span>
                            {totalMin !== null && <span>· {totalMin} min</span>}
                            {votes > 0 && (
                              <span className="inline-flex items-center gap-0.5 font-bold text-[var(--acc-text)]">
                                · <Heart size={11} className="fill-current" />{' '}
                                {votes}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {pickerTarget.kind === 'wish' ? (
                        <span
                          className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-bold ${
                            wishedByMe
                              ? 'bg-[var(--acc)] text-[var(--acc-ink)]'
                              : 'bg-[var(--surface2)] text-[var(--ink)]'
                          }`}
                        >
                          <Heart
                            size={13}
                            className={wishedByMe ? 'fill-current' : ''}
                          />
                          {wishedByMe ? 'Önskad' : 'Önska'}
                        </span>
                      ) : (
                        <span className="inline-flex h-8 shrink-0 items-center rounded-full bg-[var(--acc-soft)] px-3 text-[12px] font-bold text-[var(--acc-text)]">
                          Välj
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      {weekPickerOpen &&
        (() => {
          const staples = readPantryStaples();
          const flattened = plannedRecipeEntries.flatMap(({ entry, recipe }) =>
            recipe.ingredients.map((ing) => {
              const scaled = scaleIngredient(ing, recipe.servings, entry.servings);
              const amt =
                scaled.quantity !== null
                  ? [formatQuantity(scaled.quantity), ing.unit ?? '']
                      .filter(Boolean)
                      .join(' ')
                  : '';
              return {
                key: `${entry.id}-${ing.id}`,
                item: ing.item,
                amountText: amt,
                isPantry: isPantryStaple(ing.item, staples),
                recipeTitle: recipe.title,
                input: {
                  item: ing.item,
                  quantity: scaled.quantity,
                  unit: ing.unit,
                  recipe_id: recipe.id,
                  recipe_title: recipe.title,
                },
              };
            })
          );
          const candidates: ShoppingCandidate[] = flattened.map((f) => ({
            key: f.key,
            item: f.item,
            amountText: f.amountText,
            isPantry: f.isPantry,
            recipeTitle: f.recipeTitle,
          }));

          return (
            <ShoppingPickerModal
              title={`Skicka vecka ${isoWeek} till inköpslistan`}
              subtitle={`${plannedRecipeEntries.length} recept · basvaror är för-avbockade.`}
              candidates={candidates}
              busy={sendingWeek}
              onClose={() => setWeekPickerOpen(false)}
              onConfirm={(selectedKeys) => {
                const inputs = flattened
                  .filter((f) => selectedKeys.has(f.key))
                  .map((f) => f.input);
                setSendingWeek(true);
                void addSelectedShoppingInputs(inputs)
                  .then((itemCount) => {
                    setWeekPickerOpen(false);
                    setWeekSentInfo({
                      itemCount,
                      recipeCount: plannedRecipeEntries.length,
                    });
                    setTimeout(() => setWeekSentInfo(null), 6000);
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Kunde inte skicka veckans ingredienser till inköpslistan.'
                    )
                  )
                  .finally(() => setSendingWeek(false));
              }}
            />
          );
        })()}
    </div>
  );
}
