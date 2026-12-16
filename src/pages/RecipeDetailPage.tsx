import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Heart,
  Info,
  Languages,
  Link2,
  Pencil,
  ShoppingBag,
  Star,
  Trash2,
} from 'lucide-react';
import {
  ALLOWED_MEMBERS,
  FAMILY_NAME,
  getFamilyMemberByEmail,
} from '@/config/family';
import { useAuth } from '@/hooks/useAuth';
import { useMealPlan } from '@/hooks/useMealPlan';
import { usePreferences } from '@/hooks/usePreferences';
import { useRecipes } from '@/hooks/useRecipes';
import { useShoppingList } from '@/hooks/useShoppingList';
import { getIsoWeekNumber, getWeekDays } from '@/lib/mealPlan';
import {
  buildCookedAtIsoFromDate,
  formatRatingSv,
  formatRelativeCookedDate,
  formatShortCookedDateSv,
  getLocalDateInputValue,
} from '@/lib/recipeMeta';
import {
  convertTemperatureInText,
  formatScaledIngredient,
  type UnitSystem,
} from '@/lib/units';
import {
  fetchCachedTranslation,
  requestSwedishTranslation,
  type TranslatedRecipeData,
} from '@/services/translateRecipe';
import type { RecipeIngredient } from '@/types/recipe';

const SERVING_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

function getRecipeInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { member } = useAuth();
  const {
    getRecipeById,
    getRecipeMeta,
    loading,
    removeRecipe,
    setRecipeRating,
    setRecipeTried,
    setRecipePersonalNote,
    markCookedToday,
  } = useRecipes();
  const { addRecipeIngredients } = useShoppingList();
  const {
    weekStart,
    wishes,
    addEntry: addMealPlanEntry,
    toggleWish,
  } = useMealPlan();
  const { units: defaultUnits } = usePreferences();

  const recipe = getRecipeById(id);
  const meta = getRecipeMeta(id ?? '');
  const currentUserEmail = member?.email.toLowerCase() ?? '';
  const myState = meta.userStates[currentUserEmail];

  const [targetServings, setTargetServings] = useState<number>(4);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(defaultUnits);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cookedFeedback, setCookedFeedback] = useState<string | null>(null);
  const [customDateOpen, setCustomDateOpen] = useState(false);
  const [customCookDate, setCustomCookDate] = useState<string>(() =>
    getLocalDateInputValue(-1)
  );
  const [loggingCook, setLoggingCook] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [stateError, setStateError] = useState<string | null>(null);
  const [addedToListCount, setAddedToListCount] = useState<number | null>(null);
  const [addingToList, setAddingToList] = useState(false);
  const [translation, setTranslation] = useState<TranslatedRecipeData | null>(null);
  const [showTranslated, setShowTranslated] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [weekPickerOpen, setWeekPickerOpen] = useState(false);
  const [addingToWeek, setAddingToWeek] = useState(false);
  const [addedToWeekDayName, setAddedToWeekDayName] = useState<string | null>(null);

  const isoWeek = getIsoWeekNumber(weekStart);
  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);
  const isWishedThisWeek = Boolean(
    id &&
      currentUserEmail &&
      wishes.some(
        (w) => w.recipe_id === id && w.user_email.toLowerCase() === currentUserEmail
      )
  );
  const wishCountThisWeek = id
    ? wishes.filter((w) => w.recipe_id === id).length
    : 0;

  useEffect(() => {
    setNoteText(myState?.personal_note ?? '');
  }, [id, myState?.personal_note]);

  useEffect(() => {
    let active = true;
    setTranslation(null);
    setShowTranslated(false);
    setTranslateError(null);
    if (!id) return;
    void fetchCachedTranslation(id).then((cached) => {
      if (active && cached) {
        setTranslation(cached);
      }
    });
    return () => {
      active = false;
    };
  }, [id]);

  const activeIngredients = useMemo(() => {
    if (!recipe) return [];
    if (!showTranslated || !translation) return recipe.ingredients;
    const map = new Map(translation.ingredients.map((t) => [t.id, t]));
    return recipe.ingredients.map((ing) => {
      const tr = map.get(ing.id);
      if (!tr) return ing;
      return {
        ...ing,
        group_name: tr.group_name ?? ing.group_name,
        item: tr.item || ing.item,
        note: tr.note ?? ing.note,
      };
    });
  }, [recipe, showTranslated, translation]);

  const activeSteps = useMemo(() => {
    if (!recipe) return [];
    if (!showTranslated || !translation) return recipe.steps;
    const byId = new Map(translation.steps.map((s) => [s.id, s]));
    const byNum = new Map(translation.steps.map((s) => [s.step_number, s]));
    return recipe.steps.map((step) => {
      const tr = byId.get(step.id) ?? byNum.get(step.step_number);
      return tr?.instruction ? { ...step, instruction: tr.instruction } : step;
    });
  }, [recipe, showTranslated, translation]);

  const groupedIngredients = useMemo(() => {
    if (!recipe) return [];
    const groups: Array<{ title: string | null; items: RecipeIngredient[] }> = [];
    for (const ing of activeIngredients) {
      const groupTitle = ing.group_name?.trim() || null;
      const last = groups[groups.length - 1];
      if (!last || last.title !== groupTitle) {
        groups.push({ title: groupTitle, items: [ing] });
      } else {
        last.items.push(ing);
      }
    }
    return groups;
  }, [activeIngredients, recipe]);

  if (loading) {
    return (
      <div className="px-5 py-16 text-center text-[var(--muted)]">
        Hämtar recept...
      </div>
    );
  }

  if (!recipe) {
    return (
      <div className="px-5 py-16 text-center">
        <h1 className="font-serif-editorial text-[28px] font-medium text-[var(--ink)]">
          Receptet hittades inte
        </h1>
        <p className="mt-2 text-[15px] text-[var(--muted)]">
          Det kan ha tagits bort eller flyttats.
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

  const totalMinutes =
    (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0) || null;
  const initials = getRecipeInitials(recipe.title);

  let hasApproxValue = false;
  const renderedGroups = groupedIngredients.map((group) => ({
    title: group.title,
    items: group.items.map((ing) => {
      const formatted = formatScaledIngredient(
        ing,
        recipe.servings,
        targetServings,
        unitSystem
      );
      if (formatted.approx) hasApproxValue = true;
      return { ing, formatted };
    }),
  }));

  const displayTitle =
    showTranslated && translation ? translation.title : recipe.title;
  const displayNotes =
    showTranslated && translation ? translation.notes : recipe.notes;

  const handleTranslateToggle = () => {
    setTranslateError(null);
    if (translation) {
      setShowTranslated((prev) => !prev);
      return;
    }
    setTranslating(true);
    void requestSwedishTranslation(recipe.id)
      .then((res) => {
        setTranslation(res);
        setShowTranslated(true);
      })
      .catch((err) => {
        setTranslateError(
          err instanceof Error ? err.message : 'Kunde inte översätta receptet.'
        );
      })
      .finally(() => setTranslating(false));
  };

  const toggleIngredient = (ingId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(ingId)) next.delete(ingId);
      else next.add(ingId);
      return next;
    });
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await removeRecipe(recipe.id);
      navigate('/', { replace: true });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <article className="pb-6">
      <div className="relative h-[260px] w-full overflow-hidden bg-[var(--surface2)] sm:h-[320px]">
        {recipe.image_url ? (
          <img
            src={recipe.image_url}
            alt={recipe.title}
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{
              backgroundImage:
                'radial-gradient(circle at 50% 45%, var(--surface) 0, var(--surface2) 72%)',
            }}
          >
            <span className="font-serif-editorial flex h-28 w-28 items-center justify-center rounded-full border-[1.5px] border-[var(--line2)] text-[42px] italic text-[var(--muted)]">
              {initials}
            </span>
          </div>
        )}

        <div className="absolute top-4 right-4 left-4 flex items-center justify-between">
          <Link
            to="/"
            aria-label="Tillbaka"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[rgba(255,253,249,0.92)] text-[#2A211B] shadow-sm transition-transform active:scale-95"
          >
            <ArrowLeft size={21} />
          </Link>

          <Link
            to={`/recept/${recipe.id}/redigera`}
            aria-label="Redigera recept"
            className="flex h-11 items-center gap-1.5 rounded-full bg-[rgba(255,253,249,0.92)] px-4 text-[14px] font-semibold text-[#2A211B] shadow-sm transition-transform active:scale-95"
          >
            <Pencil size={15} />
            <span>Redigera</span>
          </Link>
        </div>
      </div>

      <div className="relative -mt-7 rounded-t-[28px] bg-[var(--bg)] px-5 pt-6">
        <div className="flex flex-wrap gap-1.5">
          <span className="inline-flex h-[30px] items-center rounded-full bg-[var(--acc-soft)] px-3 text-[13px] font-bold text-[var(--acc-text)]">
            {recipe.category}
          </span>
          {recipe.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex h-[30px] items-center rounded-full border border-[var(--line2)] px-3 text-[13px] font-medium text-[var(--ink)]"
            >
              {tag}
            </span>
          ))}
        </div>

        <h1 className="font-serif-editorial mt-3.5 text-[32px] leading-[1.1] font-medium tracking-[-0.015em] text-[var(--ink)]">
          {displayTitle}
        </h1>

        {(recipe.source_name || recipe.source_url) && (
          <div className="mt-2.5 flex items-center gap-2 text-[14px] text-[var(--muted)]">
            <Link2 size={15} className="shrink-0" />
            <span>
              Från:{' '}
              {recipe.source_url ? (
                <a
                  href={recipe.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--ink)] underline underline-offset-4"
                >
                  {recipe.source_name || recipe.source_url}
                </a>
              ) : (
                <span className="text-[var(--ink)]">{recipe.source_name}</span>
              )}
            </span>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={translating}
            onClick={handleTranslateToggle}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
              showTranslated
                ? 'border-[var(--herb)] bg-[var(--herb-soft)] text-[var(--herb-text)]'
                : 'border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface2)]'
            }`}
          >
            <Languages size={15} />
            {translating
              ? 'Översätter till svenska...'
              : translation
                ? showTranslated
                  ? 'Visar svensk översättning · Visa original'
                  : 'Visa svensk översättning'
                : 'Översätt till svenska (AI)'}
          </button>

          <button
            type="button"
            onClick={() => setWeekPickerOpen((prev) => !prev)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
              weekPickerOpen
                ? 'border-[var(--acc)] bg-[var(--acc-soft)] text-[var(--acc-text)]'
                : 'border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface2)]'
            }`}
          >
            <CalendarPlus size={15} />
            Lägg i veckomenyn
          </button>

          <button
            type="button"
            onClick={() => {
              setStateError(null);
              void toggleWish(recipe.id).catch((err) =>
                setStateError(
                  err instanceof Error
                    ? err.message
                    : 'Kunde inte uppdatera önskelistan.'
                )
              );
            }}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
              isWishedThisWeek
                ? 'border-[var(--acc)] bg-[var(--acc)] text-[var(--acc-ink)]'
                : 'border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface2)]'
            }`}
          >
            <Heart
              size={14}
              className={isWishedThisWeek ? 'fill-current' : ''}
            />
            {isWishedThisWeek
              ? `Önskad i v. ${isoWeek}${wishCountThisWeek > 1 ? ` (${wishCountThisWeek})` : ''}`
              : `Önska i v. ${isoWeek}${wishCountThisWeek > 0 ? ` (${wishCountThisWeek})` : ''}`}
          </button>
        </div>

        {weekPickerOpen && (
          <div className="linne-shadow mt-2.5 rounded-2xl bg-[var(--surface)] p-3">
            <div className="text-[12px] font-semibold text-[var(--muted)]">
              Välj dag i vecka {isoWeek} ({targetServings} port):
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {weekDays.map((day) => (
                <button
                  key={day.dayOfWeek}
                  type="button"
                  disabled={addingToWeek}
                  onClick={() => {
                    setAddingToWeek(true);
                    setStateError(null);
                    void addMealPlanEntry({
                      day_of_week: day.dayOfWeek,
                      recipe_id: recipe.id,
                      servings: targetServings,
                    })
                      .then(() => {
                        setWeekPickerOpen(false);
                        setAddedToWeekDayName(day.fullName.toLowerCase());
                        setTimeout(() => setAddedToWeekDayName(null), 5000);
                      })
                      .catch((err) =>
                        setStateError(
                          err instanceof Error
                            ? err.message
                            : 'Kunde inte lägga till i veckomenyn.'
                        )
                      )
                      .finally(() => setAddingToWeek(false));
                  }}
                  className={`h-8 rounded-full px-3 text-[12px] font-semibold transition-colors disabled:opacity-50 ${
                    day.isToday
                      ? 'bg-[var(--acc)] text-[var(--acc-ink)]'
                      : 'bg-[var(--surface2)] text-[var(--ink)] hover:bg-[var(--line)]'
                  }`}
                >
                  {day.shortName}
                </button>
              ))}
            </div>
          </div>
        )}

        {addedToWeekDayName && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl bg-[var(--herb-soft)] px-4 py-2.5 text-[13px] font-semibold text-[var(--herb-text)]">
            <span className="inline-flex items-center gap-1.5">
              <Check size={15} strokeWidth={2.6} />
              Tillagd på {addedToWeekDayName} i v. {isoWeek}!
            </span>
            <Link to="/veckomeny" className="underline underline-offset-4">
              Visa veckomeny
            </Link>
          </div>
        )}

        {translateError && (
          <div
            role="alert"
            className="mt-2.5 rounded-2xl bg-[var(--warn-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--warn-text)]"
          >
            {translateError}
          </div>
        )}

        {(recipe.prep_minutes !== null ||
          recipe.cook_minutes !== null ||
          totalMinutes !== null) && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3">
              <div className="text-[12px] text-[var(--muted)]">Förberedelse</div>
              <div className="mt-0.5 text-[18px] font-bold text-[var(--ink)]">
                {recipe.prep_minutes !== null ? `${recipe.prep_minutes} min` : '–'}
              </div>
            </div>
            <div className="linne-shadow rounded-2xl bg-[var(--surface)] p-3">
              <div className="text-[12px] text-[var(--muted)]">Tillagning</div>
              <div className="mt-0.5 text-[18px] font-bold text-[var(--ink)]">
                {recipe.cook_minutes !== null ? `${recipe.cook_minutes} min` : '–'}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--ink)] p-3 text-[var(--bg)]">
              <div className="text-[12px] opacity-80">Totalt</div>
              <div className="mt-0.5 text-[18px] font-bold">
                {totalMinutes !== null ? `${totalMinutes} min` : '–'}
              </div>
            </div>
          </div>
        )}

        <section className="linne-shadow mt-5 rounded-[22px] bg-[var(--surface)] p-4.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-serif-editorial text-[25px] leading-tight font-medium text-[var(--ink)]">
                Ingredienser
              </h2>
              {targetServings !== recipe.servings && (
                <p className="text-[12px] text-[var(--muted)]">
                  Skalat från {recipe.servings} portioner
                </p>
              )}
            </div>

            <div className="relative flex h-11 items-center gap-1.5 rounded-full bg-[var(--surface2)] px-3.5 text-[15px] font-bold text-[var(--ink)]">
              <span>{targetServings} port</span>
              <ChevronDown size={16} />
              <select
                aria-label="Välj antal portioner"
                value={targetServings}
                onChange={(e) => setTargetServings(Number(e.target.value))}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              >
                {SERVING_OPTIONS.map((num) => (
                  <option key={num} value={num}>
                    {num} {num === 1 ? 'portion' : 'portioner'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-1 rounded-[20px] bg-[var(--surface2)] p-1">
            {(['metric', 'us'] as const).map((sys) => {
              const active = unitSystem === sys;
              return (
                <button
                  key={sys}
                  type="button"
                  onClick={() => setUnitSystem(sys)}
                  className={`h-9 rounded-[16px] text-[14px] font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {sys === 'metric' ? 'Metriskt' : 'US'}
                </button>
              );
            })}
          </div>

          <div className="mt-2">
            {renderedGroups.map((group, groupIndex) => (
              <div key={`${group.title ?? 'main'}-${groupIndex}`} className="mt-2">
                {group.title && (
                  <div className="pt-3 pb-1 text-[12px] font-bold tracking-[0.08em] text-[var(--acc-text)] uppercase">
                    {group.title}
                  </div>
                )}

                {group.items.map(({ ing, formatted }) => {
                  const checked = checkedIds.has(ing.id);
                  const hasQty = Boolean(formatted.amountText);
                  return (
                    <button
                      key={ing.id}
                      type="button"
                      onClick={() => toggleIngredient(ing.id)}
                      className={`grid w-full grid-cols-[26px_92px_1fr] items-baseline gap-2.5 border-b border-dashed border-[var(--line2)] py-3 text-left text-[16px] leading-snug last:border-b-0 ${
                        checked ? 'opacity-50' : ''
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 translate-y-0.5 items-center justify-center rounded-md border-[1.5px] ${
                          checked
                            ? 'border-[var(--herb)] bg-[var(--herb)] text-white'
                            : 'border-[var(--line2)]'
                        }`}
                      >
                        {checked && <Check size={12} strokeWidth={3} />}
                      </span>

                      <span className="font-bold text-[var(--ink)]">
                        {hasQty ? (
                          <>
                            {formatted.approx && (
                              <span
                                className="mr-0.5 text-[var(--acc-text)]"
                                title="Ungefärligt mått efter omvandling eller avrundning"
                              >
                                ≈
                              </span>
                            )}
                            {formatted.amountText}
                            {formatted.unitText ? ` ${formatted.unitText}` : ''}
                          </>
                        ) : (
                          <span className="text-[var(--muted)]">–</span>
                        )}
                      </span>

                      <span className={checked ? 'line-through' : ''}>
                        <span className="text-[var(--ink)]">{ing.item}</span>
                        {ing.note && (
                          <span className="text-[var(--muted)]">, {ing.note}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {hasApproxValue && (
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-[12px] leading-relaxed text-[var(--muted)]">
              <Info size={14} className="mt-0.5 shrink-0 text-[var(--acc-text)]" />
              <span>
                Värden med <strong>≈</strong> är avrundade eller omräknade mellan
                metriskt och amerikanskt måttsystem.
              </span>
            </div>
          )}
        </section>

        <div className="mt-3.5">
          {addedToListCount !== null ? (
            <div className="flex items-center justify-between gap-3 rounded-full bg-[var(--herb-soft)] px-5 py-3 text-[15px] font-semibold text-[var(--herb-text)]">
              <span className="inline-flex items-center gap-2">
                <Check size={17} strokeWidth={2.6} />
                {addedToListCount} ingredienser tillagda i listan!
              </span>
              <Link to="/inkopslista" className="underline underline-offset-4">
                Visa lista
              </Link>
            </div>
          ) : (
            <button
              type="button"
              disabled={addingToList}
              onClick={() => {
                setAddingToList(true);
                void addRecipeIngredients(recipe, targetServings)
                  .then((count) => {
                    setAddedToListCount(count);
                    setTimeout(() => setAddedToListCount(null), 4000);
                  })
                  .catch((err) =>
                    setStateError(
                      err instanceof Error
                        ? err.message
                        : 'Kunde inte lägga till i inköpslistan.'
                    )
                  )
                  .finally(() => setAddingToList(false));
              }}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[16px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              <ShoppingBag size={18} />
              {addingToList
                ? 'Lägger till...'
                : `Lägg till i inköpslista (${targetServings} port)`}
            </button>
          )}
        </div>

        <section className="mt-7">
          <h2 className="font-serif-editorial text-[25px] font-medium text-[var(--ink)]">
            Gör så här
          </h2>

          <div className="mt-2">
            {activeSteps.map((step) => (
              <div
                key={step.id}
                className="grid grid-cols-[38px_1fr] gap-3.5 border-b border-[var(--line)] py-4 last:border-b-0"
              >
                <div className="font-serif-editorial flex h-[38px] w-[38px] items-center justify-center rounded-full border-[1.5px] border-[var(--acc)] text-[20px] font-medium text-[var(--acc)]">
                  {step.step_number}
                </div>
                <div>
                  <p className="text-[17px] leading-[1.5] text-[var(--ink)]">
                    {convertTemperatureInText(step.instruction, unitSystem)}
                  </p>
                  {step.duration_minutes !== null && (
                    <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--muted)]">
                      <Clock size={12} />
                      ca {step.duration_minutes} min
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {displayNotes && (
          <section className="linne-shadow mt-6 rounded-[20px] bg-[var(--surface)] p-4.5">
            <h2 className="text-[14px] font-bold text-[var(--ink)]">Anteckningar</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--muted)]">
              {displayNotes}
            </p>
          </section>
        )}

        <section className="linne-shadow mt-7 rounded-[22px] bg-[var(--surface)] p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-serif-editorial text-[24px] leading-tight font-medium text-[var(--ink)]">
                {FAMILY_NAME}
              </h2>
              <p className="mt-0.5 text-[14px] text-[var(--muted)]">
                {meta.cookCount > 0
                  ? `Lagad ${meta.cookCount} ${meta.cookCount === 1 ? 'gång' : 'gånger'} · senast ${formatRelativeCookedDate(meta.lastCookedAt).toLowerCase()}`
                  : 'Ej lagad än'}
              </p>
            </div>

            <div className="shrink-0 text-right">
              <div className="font-serif-editorial text-[32px] leading-none font-medium text-[var(--ink)]">
                {formatRatingSv(meta.averageRating)}
              </div>
              <div className="mt-0.5 text-[12px] text-[var(--muted)]">
                {meta.ratingCount > 0
                  ? `Snitt (${meta.ratingCount} betyg)`
                  : 'Snittbetyg'}
              </div>
            </div>
          </div>

          {stateError && (
            <div
              role="alert"
              className="mt-3 rounded-xl bg-[var(--warn-soft)] px-3 py-2 text-[13px] font-medium text-[var(--warn-text)]"
            >
              {stateError}
            </div>
          )}

          <div className="mt-4 text-[14px] font-bold text-[var(--ink)]">Mitt betyg</div>
          <div className="mt-1 -ml-1.5 flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((star) => {
              const filled = (myState?.rating ?? 0) >= star;
              return (
                <button
                  key={star}
                  type="button"
                  aria-label={`Sätt betyg ${star} av 5`}
                  onClick={() => {
                    setStateError(null);
                    const next = myState?.rating === star ? null : star;
                    void setRecipeRating(recipe.id, next).catch((err) =>
                      setStateError(
                        err instanceof Error ? err.message : 'Kunde inte spara betyg.'
                      )
                    );
                  }}
                  className="flex h-11 w-11 items-center justify-center rounded-full transition-transform active:scale-90"
                >
                  <Star
                    size={28}
                    className={
                      filled
                        ? 'fill-[var(--acc)] text-[var(--acc)]'
                        : 'fill-[var(--star-off)] text-[var(--star-off)]'
                    }
                  />
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-y border-[var(--line)] py-3">
            <span className="text-[16px] font-semibold text-[var(--ink)]">Provat</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(myState?.tried)}
              aria-label="Provat"
              onClick={() => {
                setStateError(null);
                void setRecipeTried(recipe.id, !myState?.tried).catch((err) =>
                  setStateError(
                    err instanceof Error ? err.message : 'Kunde inte uppdatera status.'
                  )
                );
              }}
              className={`relative h-8 w-[52px] rounded-full transition-colors ${
                myState?.tried ? 'bg-[var(--herb)]' : 'bg-[var(--line2)]'
              }`}
            >
              <span
                className={`absolute top-[3px] left-[3px] h-[26px] w-[26px] rounded-full bg-white shadow-sm transition-transform ${
                  myState?.tried ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {(() => {
            const handleLogCooked = (dateIso: string) => {
              setStateError(null);
              setLoggingCook(true);
              void markCookedToday(recipe.id, buildCookedAtIsoFromDate(dateIso))
                .then(() => {
                  setCustomDateOpen(false);
                  setCookedFeedback(`Loggad ${formatShortCookedDateSv(dateIso)}!`);
                  setTimeout(() => setCookedFeedback(null), 2500);
                })
                .catch((err) =>
                  setStateError(
                    err instanceof Error
                      ? err.message
                      : 'Kunde inte logga matlagning.'
                  )
                )
                .finally(() => setLoggingCook(false));
            };

            return (
              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  disabled={loggingCook}
                  onClick={() => handleLogCooked(getLocalDateInputValue(0))}
                  className={`flex h-[50px] w-full items-center justify-center gap-2 rounded-full border-[1.5px] text-[16px] font-semibold transition-colors disabled:opacity-60 ${
                    cookedFeedback
                      ? 'border-[var(--herb)] bg-[var(--herb-soft)] text-[var(--herb-text)]'
                      : 'border-[var(--ink)] text-[var(--ink)] hover:bg-[var(--surface2)]'
                  }`}
                >
                  <Check size={18} strokeWidth={2.3} />
                  {cookedFeedback ?? 'Vi lagade den idag'}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={loggingCook}
                    onClick={() => handleLogCooked(getLocalDateInputValue(-1))}
                    className="flex h-10 items-center justify-center rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3 text-[13px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)] disabled:opacity-60"
                  >
                    Vi lagade den igår
                  </button>

                  <button
                    type="button"
                    disabled={loggingCook}
                    onClick={() => {
                      setCustomCookDate(getLocalDateInputValue(-1));
                      setCustomDateOpen((prev) => !prev);
                    }}
                    className={`flex h-10 items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors disabled:opacity-60 ${
                      customDateOpen
                        ? 'border-[var(--acc)] bg-[var(--acc-soft)] text-[var(--acc-text)]'
                        : 'border-[var(--line2)] bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--surface2)]'
                    }`}
                  >
                    <Calendar size={14} />
                    Välj datum
                  </button>
                </div>

                {customDateOpen && (
                  <div className="flex items-center gap-2 rounded-2xl bg-[var(--bg)] p-2.5">
                    <input
                      type="date"
                      aria-label="Datum när rätten lagades"
                      max={getLocalDateInputValue(0)}
                      value={customCookDate}
                      onChange={(e) => setCustomCookDate(e.target.value)}
                      className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--acc)]"
                    />
                    <button
                      type="button"
                      disabled={!customCookDate || loggingCook}
                      onClick={() => {
                        if (customCookDate) handleLogCooked(customCookDate);
                      }}
                      className="h-10 shrink-0 rounded-xl bg-[var(--ink)] px-4 text-[13px] font-semibold text-[var(--bg)] disabled:opacity-50"
                    >
                      Logga
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="mt-4 divide-y divide-[var(--line)]/60">
            {ALLOWED_MEMBERS.map((fam) => {
              const famRating = meta.userStates[fam.email]?.rating ?? null;
              return (
                <div key={fam.email} className="flex items-center gap-3 py-2">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-[#2A211B]"
                    style={{ backgroundColor: fam.avatarBg }}
                  >
                    {fam.initial}
                  </span>
                  <span className="flex-1 text-[15px] font-medium text-[var(--ink)]">
                    {fam.name}
                  </span>
                  {famRating !== null ? (
                    <span className="flex items-center gap-0.5" aria-label={`${famRating} av 5`}>
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          size={14}
                          className={
                            s <= famRating
                              ? 'fill-[var(--acc)] text-[var(--acc)]'
                              : 'fill-[var(--star-off)] text-[var(--star-off)]'
                          }
                        />
                      ))}
                    </span>
                  ) : (
                    <span className="text-[13px] text-[var(--muted)]">Ej betygsatt</span>
                  )}
                </div>
              );
            })}
          </div>

          {meta.cookLogs.length > 0 && (
            <div className="mt-3 border-t border-[var(--line)] pt-3">
              <div className="text-[13px] font-bold text-[var(--muted)]">
                Senast lagad
              </div>
              <div className="mt-1.5 space-y-1">
                {meta.cookLogs.slice(0, 3).map((entry) => {
                  const who = getFamilyMemberByEmail(entry.cooked_by_email);
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between text-[13px] text-[var(--muted)]"
                    >
                      <span>{who?.name ?? entry.cooked_by_email}</span>
                      <span>{formatRelativeCookedDate(entry.cooked_at)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-4">
            <div className="flex items-center justify-between">
              <label
                htmlFor="personal-recipe-note"
                className="text-[14px] font-bold text-[var(--ink)]"
              >
                Min anteckning
              </label>
              {noteSaved && (
                <span className="text-[12px] font-semibold text-[var(--herb-text)]">
                  Sparad
                </span>
              )}
            </div>
            <textarea
              id="personal-recipe-note"
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              onBlur={() => {
                if ((myState?.personal_note ?? '') === noteText) return;
                void setRecipePersonalNote(recipe.id, noteText)
                  .then(() => {
                    setNoteSaved(true);
                    setTimeout(() => setNoteSaved(false), 2000);
                  })
                  .catch((err) =>
                    setStateError(
                      err instanceof Error ? err.message : 'Kunde inte spara anteckning.'
                    )
                  );
              }}
              placeholder="Skriv en egen kommentar, t.ex. 'Ta lite mindre salt nästa gång'..."
              className="mt-1.5 w-full rounded-2xl bg-[var(--bg)] p-3 text-[15px] leading-relaxed text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
          </div>
        </section>

        <div className="mt-7 flex flex-col gap-2.5">
          <Link
            to={`/recept/${recipe.id}/redigera`}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[var(--line2)] bg-[var(--surface)] text-[15px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)]"
          >
            <Pencil size={16} />
            Redigera recept
          </Link>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[var(--line)] text-[15px] font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--surface)]"
            >
              <Trash2 size={16} />
              Ta bort recept
            </button>
          ) : (
            <div className="linne-shadow rounded-[20px] border border-[var(--line2)] bg-[var(--surface)] p-4">
              <p className="text-[15px] font-semibold text-[var(--ink)]">
                Vill du verkligen ta bort ”{recipe.title}”?
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-11 rounded-full border border-[var(--line2)] text-[14px] font-semibold text-[var(--ink)]"
                >
                  Avbryt
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="h-11 rounded-full bg-[var(--danger)] text-[14px] font-semibold text-white disabled:opacity-60"
                >
                  {deleting ? 'Tar bort...' : 'Ja, ta bort'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
