import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Check,
  Clock,
  Globe,
  Info,
  Link2,
  Loader2,
} from 'lucide-react';
import { useHouseholds } from '@/hooks/useHouseholds';
import { usePreferences } from '@/hooks/usePreferences';
import { useRecipes } from '@/hooks/useRecipes';
import { getDefaultDisplayServings } from '@/lib/scaling';
import {
  convertTemperatureInText,
  formatScaledIngredient,
  type UnitSystem,
} from '@/lib/units';
import {
  fetchGlobalRecipe,
  saveGlobalRecipeToHousehold,
  type GlobalRecipeDetail,
} from '@/services/globalRecipes';
import type { RecipeIngredient } from '@/types/recipe';

const SERVING_OPTIONS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
] as const;

function getRecipeInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function GlobalRecipePage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { households, activeHouseholdId, switchHousehold } = useHouseholds();
  const { refresh: refreshRecipes } = useRecipes();
  const { units: defaultUnits } = usePreferences();

  const [detail, setDetail] = useState<GlobalRecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [targetServings, setTargetServings] = useState<number>(4);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(defaultUnits);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());

  const [selectedHouseholdId, setSelectedHouseholdId] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<{
    recipeId: string;
    householdId: string;
    householdName: string;
  } | null>(null);
  const [openingSaved, setOpeningSaved] = useState(false);

  useEffect(() => {
    if (!id) {
      setError('Recept-ID saknas.');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    void fetchGlobalRecipe(id, activeHouseholdId)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        setTargetServings(getDefaultDisplayServings(res.recipe.display_servings));
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Receptet hittades inte eller delas inte längre globalt.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeHouseholdId, id]);

  useEffect(() => {
    if (households.length === 0) return;
    if (
      activeHouseholdId &&
      households.some((h) => h.id === activeHouseholdId)
    ) {
      setSelectedHouseholdId(activeHouseholdId);
    } else {
      setSelectedHouseholdId(households[0].id);
    }
  }, [activeHouseholdId, households]);

  const recipe = detail?.recipe ?? null;

  const groupedIngredients = useMemo(() => {
    if (!recipe) return [];
    const groups: Array<{ title: string | null; items: RecipeIngredient[] }> = [];
    for (const ing of recipe.ingredients) {
      const groupTitle = ing.group_name?.trim() || null;
      const last = groups[groups.length - 1];
      if (!last || last.title !== groupTitle) {
        groups.push({ title: groupTitle, items: [ing] });
      } else {
        last.items.push(ing);
      }
    }
    return groups;
  }, [recipe]);

  const toggleIngredient = (ingId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(ingId)) next.delete(ingId);
      else next.add(ingId);
      return next;
    });
  };

  const handleSave = async () => {
    setSaveError(null);
    setSaving(true);
    try {
      const targetId = selectedHouseholdId || activeHouseholdId || undefined;
      const res = await saveGlobalRecipeToHousehold(id, targetId);
      const hhName =
        households.find((h) => h.id === res.householdId)?.name ?? 'din kokbok';
      setSavedResult({
        recipeId: res.recipeId,
        householdId: res.householdId,
        householdName: hhName,
      });
      if (res.householdId === activeHouseholdId) {
        setDetail((prev) =>
          prev
            ? { ...prev, in_my_cookbook: true, my_recipe_id: res.recipeId }
            : prev
        );
        await refreshRecipes(res.householdId);
      }
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Kunde inte spara receptet i din kokbok.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenSaved = async (targetHouseholdId: string, recipeId: string) => {
    setOpeningSaved(true);
    try {
      if (targetHouseholdId && targetHouseholdId !== activeHouseholdId) {
        await switchHousehold(targetHouseholdId);
      }
      await refreshRecipes(targetHouseholdId || undefined);
      navigate(`/recept/${recipeId}`);
    } finally {
      setOpeningSaved(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-[var(--muted)]">
        <Loader2 size={24} className="animate-spin text-[var(--acc)]" />
        <span>Hämtar globalt recept...</span>
      </div>
    );
  }

  if (error || !recipe || !detail) {
    return (
      <div className="px-5 py-16 text-center">
        <h1 className="font-serif-editorial text-[28px] font-medium text-[var(--ink)]">
          Receptet hittades inte
        </h1>
        <p className="mt-2 text-[15px] text-[var(--muted)]">
          {error || 'Det kan ha gjorts privat eller tagits bort.'}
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

  return (
    <article className="pb-10">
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
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Tillbaka"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[rgba(255,253,249,0.92)] text-[#2A211B] shadow-sm transition-transform active:scale-95"
          >
            <ArrowLeft size={21} />
          </button>

          <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[rgba(255,253,249,0.92)] px-3.5 text-[12px] font-bold text-[#2A211B] shadow-sm">
            <Globe size={14} />
            Globalt delat recept
          </span>
        </div>
      </div>

      <div className="relative -mt-7 rounded-t-[28px] bg-[var(--bg)] px-5 pt-6">
        {/* Spara / redan i kokbok */}
        <div className="mb-4">
          {savedResult ? (
            <div className="linne-shadow flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-[var(--herb-soft)] p-4 text-[var(--herb-text)]">
              <div className="flex items-center gap-2 text-[14px] font-bold">
                <Check size={18} strokeWidth={2.6} />
                <span>Sparat i {savedResult.householdName}!</span>
              </div>
              <button
                type="button"
                disabled={openingSaved}
                onClick={() =>
                  void handleOpenSaved(
                    savedResult.householdId,
                    savedResult.recipeId
                  )
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--herb)] px-4 text-[13px] font-semibold text-white disabled:opacity-60"
              >
                {openingSaved && <Loader2 size={14} className="animate-spin" />}
                Öppna receptet
                <ArrowRight size={14} />
              </button>
            </div>
          ) : detail.in_my_cookbook && detail.my_recipe_id ? (
            <div className="linne-shadow flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-[var(--herb-soft)] p-4 text-[var(--herb-text)]">
              <div className="flex items-center gap-2 text-[14px] font-bold">
                <Check size={18} strokeWidth={2.6} />
                <span>Finns redan i din kokbok</span>
              </div>
              <Link
                to={`/recept/${detail.my_recipe_id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--herb)] px-4 text-[13px] font-semibold text-white"
              >
                Öppna
                <ArrowRight size={14} />
              </Link>
            </div>
          ) : (
            <div className="linne-shadow space-y-3 rounded-[22px] bg-[var(--surface)] p-4">
              <div>
                <div className="text-[14px] font-bold text-[var(--ink)]">
                  Spara i min kokbok
                </div>
                <p className="text-[12px] text-[var(--muted)]">
                  Skapar en egen kopia (privat som standard) som du kan redigera,
                  betygsätta och lägga i veckomenyn.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {households.length > 1 && (
                  <select
                    aria-label="Välj kokbok"
                    value={selectedHouseholdId}
                    onChange={(e) => setSelectedHouseholdId(e.target.value)}
                    className="h-10 min-w-[160px] flex-1 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[14px] font-medium text-[var(--ink)] outline-none"
                  >
                    {households.map((hh) => (
                      <option key={hh.id} value={hh.id}>
                        {hh.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  disabled={saving || households.length === 0}
                  onClick={() => void handleSave()}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--acc)] px-5 text-[14px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <BookmarkPlus size={16} />
                  )}
                  {saving ? 'Sparar...' : 'Spara i min kokbok'}
                </button>
              </div>

              {saveError && (
                <div
                  role="alert"
                  className="rounded-xl bg-[var(--warn-soft)] px-3 py-2 text-[13px] font-medium text-[var(--warn-text)]"
                >
                  {saveError}
                </div>
              )}
            </div>
          )}
        </div>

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
          {recipe.title}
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

        {(recipe.prep_minutes !== null ||
          recipe.cook_minutes !== null ||
          totalMinutes !== null) && (
          <div className="mt-4 flex flex-wrap gap-2 text-[13px] font-semibold text-[var(--muted)]">
            {recipe.prep_minutes !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-1">
                <Clock size={13} />
                Förb. {recipe.prep_minutes} min
              </span>
            )}
            {recipe.cook_minutes !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-1">
                <Clock size={13} />
                Tillagning {recipe.cook_minutes} min
              </span>
            )}
            {totalMinutes !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-1 text-[var(--ink)]">
                Totalt {totalMinutes} min
              </span>
            )}
          </div>
        )}

        {recipe.ingredients.length > 0 && (
          <section className="linne-shadow mt-6 rounded-[24px] bg-[var(--surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif-editorial text-[26px] leading-none font-medium text-[var(--ink)]">
                Ingredienser
              </h2>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Antal portioner"
                  value={targetServings}
                  onChange={(e) => setTargetServings(Number(e.target.value))}
                  className="h-9 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3 text-[13px] font-semibold text-[var(--ink)] outline-none"
                >
                  {SERVING_OPTIONS.map((count) => (
                    <option key={count} value={count}>
                      {count} port
                    </option>
                  ))}
                </select>

                <div className="inline-flex h-9 rounded-full bg-[var(--surface2)] p-0.5 text-[12px] font-bold">
                  <button
                    type="button"
                    onClick={() => setUnitSystem('metric')}
                    className={`rounded-full px-2.5 transition-colors ${
                      unitSystem === 'metric'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    Metriskt
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnitSystem('us')}
                    className={`rounded-full px-2.5 transition-colors ${
                      unitSystem === 'us'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    US
                  </button>
                </div>
              </div>
            </div>

            {targetServings !== recipe.servings && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--acc-soft)] px-3 py-2 text-[12px] font-medium text-[var(--acc-text)]">
                <Info size={14} className="shrink-0" />
                <span>
                  Skalat från {recipe.servings} till {targetServings} portioner.
                </span>
              </div>
            )}

            <div className="mt-4 space-y-4">
              {renderedGroups.map((group, gIdx) => (
                <div key={`${group.title ?? 'main'}-${gIdx}`}>
                  {group.title && (
                    <h3 className="mb-2 text-[12px] font-bold tracking-[0.06em] text-[var(--acc-text)] uppercase">
                      {group.title}
                    </h3>
                  )}
                  <ul className="divide-y divide-[var(--line)]">
                    {group.items.map(({ ing, formatted }) => {
                      const checked = checkedIds.has(ing.id);
                      const amountLabel = [
                        formatted.amountText
                          ? `${formatted.approx ? '≈' : ''}${formatted.amountText}`
                          : '',
                        formatted.unitText,
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <li key={ing.id}>
                          <button
                            type="button"
                            onClick={() => toggleIngredient(ing.id)}
                            className="flex w-full items-start gap-3 py-2.5 text-left transition-opacity"
                          >
                            <span
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                checked
                                  ? 'border-[var(--herb)] bg-[var(--herb)] text-white'
                                  : 'border-[var(--line2)] bg-[var(--bg)]'
                              }`}
                            >
                              {checked && <Check size={13} strokeWidth={3} />}
                            </span>
                            <span
                              className={`w-24 shrink-0 text-[15px] font-bold text-[var(--ink)] ${
                                checked ? 'line-through opacity-50' : ''
                              }`}
                            >
                              {amountLabel || '–'}
                            </span>
                            <span
                              className={`min-w-0 flex-1 text-[15px] text-[var(--ink)] ${
                                checked ? 'line-through opacity-50' : ''
                              }`}
                            >
                              {ing.item}
                              {ing.note ? (
                                <span className="text-[var(--muted)]">
                                  , {ing.note}
                                </span>
                              ) : null}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            {hasApproxValue && (
              <p className="mt-3 text-[12px] text-[var(--muted)]">
                ≈ anger ungefärlig omräkning mellan måttsystem.
              </p>
            )}
          </section>
        )}

        {recipe.steps.length > 0 && (
          <section className="mt-7">
            <h2 className="font-serif-editorial text-[26px] leading-none font-medium text-[var(--ink)]">
              Gör så här
            </h2>

            {targetServings !== recipe.servings && (
              <p className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-[var(--acc-text)]">
                <Info size={14} className="shrink-0" />
                OBS: Eventuella mängder i stegen avser {recipe.servings}{' '}
                portioner.
              </p>
            )}

            <ol className="mt-4 space-y-4">
              {recipe.steps.map((step) => (
                <li
                  key={step.id}
                  className="linne-shadow flex items-start gap-3.5 rounded-[22px] bg-[var(--surface)] p-4"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--acc-soft)] text-[14px] font-bold text-[var(--acc-text)]">
                    {step.step_number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] leading-relaxed text-[var(--ink)]">
                      {convertTemperatureInText(step.instruction, unitSystem)}
                    </p>
                    {typeof step.duration_minutes === 'number' &&
                      step.duration_minutes > 0 && (
                        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-2.5 py-1 text-[12px] font-semibold text-[var(--muted)]">
                          <Clock size={12} />
                          ca {step.duration_minutes} min
                        </span>
                      )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {recipe.notes?.trim() && (
          <section className="linne-shadow mt-7 rounded-[24px] bg-[var(--surface)] p-5">
            <h2 className="text-[15px] font-bold text-[var(--ink)]">
              Anteckningar
            </h2>
            <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--muted)]">
              {recipe.notes}
            </p>
          </section>
        )}
      </div>
    </article>
  );
}
