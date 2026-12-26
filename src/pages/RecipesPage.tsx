import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  Globe,
  Loader2,
  Plus,
  Refrigerator,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { FridgeSearchModal } from '@/components/FridgeSearchModal';
import { HouseholdSwitcher } from '@/components/HouseholdSwitcher';
import { RECIPE_CATEGORIES, type RecipeCategory } from '@/config/family';
import { useAuth } from '@/hooks/useAuth';
import { useCollections } from '@/hooks/useCollections';
import { useHouseholds } from '@/hooks/useHouseholds';
import { useRecipes } from '@/hooks/useRecipes';
import {
  EMPTY_RECIPE_META,
  filterAndSortRecipes,
  formatRatingSv,
  formatRelativeCookedDate,
} from '@/lib/recipeMeta';
import { normalizeTags } from '@/lib/recipeTools';
import {
  searchGlobalRecipes,
  type GlobalRecipeSummary,
} from '@/services/globalRecipes';
import type { RecipeSortOption, TriedFilterOption } from '@/types/recipe';

const SORT_LABELS: Record<RecipeSortOption, string> = {
  newest: 'Nyast',
  rating: 'Högst betyg',
  lastCooked: 'Senast lagad',
  title: 'Titel A–Ö',
};

const TRIED_OPTIONS: readonly { value: TriedFilterOption; label: string }[] = [
  { value: 'all', label: 'Alla' },
  { value: 'tried', label: 'Provade' },
  { value: 'untried', label: 'Oprovade' },
];

const RATING_OPTIONS: readonly { value: number | null; label: string }[] = [
  { value: null, label: 'Alla' },
  { value: 3, label: '3+ ★' },
  { value: 4, label: '4+ ★' },
  { value: 4.5, label: '4,5+ ★' },
];

function getInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function RecipesPage() {
  const { member, isLiveSupabase } = useAuth();
  const {
    activeHousehold,
    activeHouseholdId,
    loading: householdsLoading,
    createHousehold,
  } = useHouseholds();
  const { recipes, metaMap, loading, error } = useRecipes();
  const { collections } = useCollections();

  const [scope, setScope] = useState<'mine' | 'global'>('mine');
  const [globalItems, setGlobalItems] = useState<GlobalRecipeSummary[]>([]);
  const [globalTotal, setGlobalTotal] = useState(0);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [firstBookName, setFirstBookName] = useState('');
  const [creatingFirstBook, setCreatingFirstBook] = useState(false);
  const [firstBookError, setFirstBookError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Alla' | RecipeCategory>('Alla');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<RecipeSortOption>('newest');
  const [filterOpen, setFilterOpen] = useState(false);
  const [fridgeOpen, setFridgeOpen] = useState(false);
  const [triedFilter, setTriedFilter] = useState<TriedFilterOption>('all');
  const [minRating, setMinRating] = useState<number | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const allTags = useMemo(() => {
    const collected: string[] = [];
    for (const r of recipes) {
      collected.push(...r.tags);
    }
    return normalizeTags(collected).sort((a, b) => a.localeCompare(b, 'sv'));
  }, [recipes]);

  const activeFilterCount =
    (triedFilter !== 'all' ? 1 : 0) +
    (minRating !== null ? 1 : 0) +
    (selectedCollectionId !== null ? 1 : 0) +
    selectedTags.length;

  const filtered = useMemo(() => {
    const base = filterAndSortRecipes({
      recipes,
      metaMap,
      currentUserEmail: member?.email ?? null,
      query,
      category: selectedCategory,
      triedFilter,
      minRating,
      selectedTags,
      sortBy,
    });
    if (!selectedCollectionId) return base;
    const col = collections.find((c) => c.id === selectedCollectionId);
    if (!col) return base;
    const idSet = new Set(col.recipeIds);
    return base.filter((r) => idSet.has(r.id));
  }, [
    recipes,
    metaMap,
    member?.email,
    query,
    selectedCategory,
    selectedCollectionId,
    collections,
    triedFilter,
    minRating,
    selectedTags,
    sortBy,
  ]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  useEffect(() => {
    if (!isLiveSupabase || scope !== 'global') return;
    let active = true;
    setGlobalLoading(true);
    setGlobalError(null);
    const timer = setTimeout(() => {
      void searchGlobalRecipes({
        query: query.trim(),
        category: selectedCategory,
        householdId: activeHouseholdId,
      })
        .then((res) => {
          if (!active) return;
          setGlobalItems(res.items);
          setGlobalTotal(res.total);
        })
        .catch((err) => {
          if (!active) return;
          setGlobalError(
            err instanceof Error
              ? err.message
              : 'Kunde inte söka globala recept.'
          );
        })
        .finally(() => {
          if (active) setGlobalLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activeHouseholdId, isLiveSupabase, query, scope, selectedCategory]);

  const clearAllFilters = () => {
    setQuery('');
    setSelectedCategory('Alla');
    setSelectedCollectionId(null);
    setTriedFilter('all');
    setMinRating(null);
    setSelectedTags([]);
  };

  const userEmailKey = member?.email.toLowerCase() ?? '';

  return (
    <div className="pt-10">
      <header className="flex items-end justify-between px-5">
        <div className="flex items-center gap-3">
          <BrandMark size="sm" showWordmark={false} />
          <div>
            <HouseholdSwitcher />
            <h1 className="font-serif-editorial text-[36px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
              Recept
            </h1>
          </div>
        </div>

        <Link
          to="/mer"
          aria-label="Konto och inställningar"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--line)] text-[15px] font-bold text-[#2A211B] transition-opacity hover:opacity-85"
          style={{ backgroundColor: member?.avatarBg ?? 'var(--surface2)' }}
        >
          {member?.initial ?? 'B'}
        </Link>
      </header>

      {isLiveSupabase && (
        <div className="mt-4 px-5">
          <div className="grid grid-cols-2 gap-1 rounded-[20px] bg-[var(--surface2)] p-1">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-[16px] text-[14px] font-semibold transition-colors ${
                scope === 'mine'
                  ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <BookOpen size={15} />
              Min kokbok
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('global');
                setFilterOpen(false);
              }}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-[16px] text-[14px] font-semibold transition-colors ${
                scope === 'global'
                  ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Globe size={15} />
              Alla globala
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 flex gap-2 px-5">
        <div className="flex h-[50px] min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 linne-shadow">
          <Search size={18} className="shrink-0 text-[var(--muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sök recept, ingrediens eller tagg..."
            className="min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Rensa sökning"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface2)]"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {scope === 'mine' && (
          <button
            type="button"
            onClick={() => setFilterOpen((prev) => !prev)}
            aria-label="Filtrera recept"
            aria-expanded={filterOpen}
            className="relative flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-2xl bg-[var(--ink)] text-[var(--bg)] transition-opacity hover:opacity-90"
          >
            <SlidersHorizontal size={19} />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--acc)] px-1 text-[11px] font-bold text-[var(--acc-ink)] ring-2 ring-[var(--bg)]">
                {activeFilterCount}
              </span>
            )}
          </button>
        )}
      </div>

      {scope === 'mine' && filterOpen && (
        <div className="animate-br-rise linne-shadow mx-5 mt-3 rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="font-serif-editorial text-[22px] font-medium text-[var(--ink)]">
              Filter
            </span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[14px] font-semibold text-[var(--acc-text)]"
              >
                Rensa filter
              </button>
            )}
          </div>

          <div className="mt-3">
            <div className="mb-1.5 text-[13px] font-bold text-[var(--ink)]">Provat</div>
            <div className="grid grid-cols-3 gap-1 rounded-[18px] bg-[var(--surface2)] p-1">
              {TRIED_OPTIONS.map((opt) => {
                const active = triedFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTriedFilter(opt.value)}
                    className={`h-9 rounded-[14px] text-[13px] font-semibold transition-colors ${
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
          </div>

          <div className="mt-3.5">
            <div className="mb-1.5 text-[13px] font-bold text-[var(--ink)]">
              Lägsta snittbetyg
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {RATING_OPTIONS.map((opt) => {
                const active = minRating === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setMinRating(opt.value)}
                    className={`h-9 rounded-xl border text-[13px] font-bold transition-colors ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                        : 'border-[var(--line2)] bg-[var(--bg)] text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {allTags.length > 0 && (
            <div className="mt-3.5">
              <div className="mb-1.5 text-[13px] font-bold text-[var(--ink)]">Taggar</div>
              <div className="flex flex-wrap gap-1.5">
                {allTags.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`h-8 rounded-full border px-3 text-[13px] font-semibold transition-colors ${
                        active
                          ? 'border-[var(--acc)] bg-[var(--acc-soft)] text-[var(--acc-text)]'
                          : 'border-[var(--line2)] bg-[var(--bg)] text-[var(--ink)]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-3.5 flex flex-wrap gap-2 px-5">
        {(['Alla', ...RECIPE_CATEGORIES] as const).map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`h-9 rounded-full border px-3.5 text-[14px] font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                  : 'border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface2)]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {scope === 'mine' && collections.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 px-5">
          {collections.map((col) => {
            const active = selectedCollectionId === col.id;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() =>
                  setSelectedCollectionId(active ? null : col.id)
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors ${
                  active
                    ? 'border-[var(--acc)] bg-[var(--acc)] text-[var(--acc-ink)]'
                    : 'border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface2)]'
                }`}
              >
                <Bookmark size={13} className={active ? 'fill-current' : ''} />
                <span>{col.name}</span>
                <span className="text-[11px] opacity-75">
                  {col.recipeIds.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {scope === 'global' ? (
        <div className="mt-3.5 px-5 pb-6">
          <div className="flex items-center justify-between gap-2 text-[14px] text-[var(--muted)]">
            <span>
              {globalLoading
                ? 'Söker bland globala recept...'
                : `${globalTotal} anonyma recept hittades`}
            </span>
            <span className="inline-flex items-center gap-1 text-[12px]">
              <Globe size={13} />
              Dubbletter sammanslagna
            </span>
          </div>

          {globalError && (
            <div
              role="alert"
              className="mt-3 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
            >
              {globalError}
            </div>
          )}

          {globalLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[var(--muted)]">
              <Loader2 size={20} className="animate-spin text-[var(--acc)]" />
              <span>Hämtar globala recept...</span>
            </div>
          ) : globalItems.length > 0 ? (
            <div className="mt-2.5 flex flex-col gap-2.5">
              {globalItems.map((item) => {
                const totalMinutes =
                  (item.prep_minutes ?? 0) + (item.cook_minutes ?? 0) || null;
                const initials = getInitials(item.title);
                const targetUrl =
                  item.in_my_cookbook && item.my_recipe_id
                    ? `/recept/${item.my_recipe_id}`
                    : `/globalt/${item.id}`;

                return (
                  <Link
                    key={item.id}
                    to={targetUrl}
                    className="linne-shadow flex gap-3.5 rounded-[20px] bg-[var(--surface)] p-2.5 text-left transition-colors hover:bg-[var(--surface2)]/40"
                  >
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-[14px] bg-[var(--surface2)]">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.title}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <span className="font-serif-editorial flex h-[60px] w-[60px] items-center justify-center rounded-full border-[1.5px] border-[var(--line2)] text-[22px] italic text-[var(--muted)]">
                            {initials}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 pr-1">
                      <h2 className="font-serif-editorial text-[20px] leading-[1.18] font-medium text-[var(--ink)]">
                        {item.title}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-[var(--muted)]">
                        <span>{item.category}</span>
                        {totalMinutes !== null && (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap">
                            <Clock size={14} />
                            {totalMinutes} min
                          </span>
                        )}
                        <span className="whitespace-nowrap">
                          {item.ingredient_count} ingr.
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[12px]">
                        {item.in_my_cookbook && (
                          <span className="inline-flex h-[22px] items-center gap-1 rounded-full bg-[var(--herb-soft)] px-2 font-bold text-[var(--herb-text)]">
                            <Check size={11} strokeWidth={3} />
                            I din kokbok
                          </span>
                        )}
                        {item.duplicate_count > 1 && (
                          <span className="text-[var(--muted)]">
                            I {item.duplicate_count} kokböcker
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="mt-6 rounded-[22px] border-[1.5px] border-dashed border-[var(--line2)] px-5 py-8 text-center">
              <div className="font-serif-editorial text-[22px] text-[var(--ink)]">
                Inga globala recept matchade sökningen
              </div>
              <p className="mt-1 text-[14px] text-[var(--muted)]">
                Prova ett annat sökord eller byt kategori.
              </p>
            </div>
          )}
        </div>
      ) : (
      <>
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 px-5">
        <span className="text-[14px] text-[var(--muted)]">
          {loading
            ? 'Hämtar recept...'
            : `${filtered.length} ${filtered.length === 1 ? 'recept' : 'recept'}`}
        </span>

        <div className="flex items-center gap-2">
          <div className="relative inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[14px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]">
            <span>{SORT_LABELS[sortBy]}</span>
            <ChevronDown size={15} />
            <select
              aria-label="Sortera recept"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as RecipeSortOption)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            >
              {(Object.keys(SORT_LABELS) as RecipeSortOption[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setFridgeOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-3 text-[13px] font-bold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)]"
          >
            <Refrigerator size={14} className="text-[var(--acc-text)]" />
            Töm kylen
          </button>

          <Link
            to="/recept/nytt"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--acc-soft)] px-3.5 text-[13px] font-bold text-[var(--acc-text)] transition-opacity hover:opacity-90"
          >
            <Plus size={15} strokeWidth={2.4} />
            Nytt recept
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-5 mt-3 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
        >
          {error}
        </div>
      )}

      {isLiveSupabase && !householdsLoading && !activeHousehold ? (
        <div className="mx-5 mt-6 rounded-[22px] border-[1.5px] border-dashed border-[var(--line2)] bg-[var(--surface)] px-5 py-8 text-center">
          <div className="font-serif-editorial text-[24px] text-[var(--ink)]">
            Skapa din första kokbok
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--muted)]">
            Du är inte med i någon kokbok ännu. Skapa en egen eller öppna en
            inbjudningslänk.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = firstBookName.trim();
              if (!trimmed) return;
              setCreatingFirstBook(true);
              setFirstBookError(null);
              void createHousehold(trimmed)
                .then(() => setFirstBookName(''))
                .catch((err) =>
                  setFirstBookError(
                    err instanceof Error
                      ? err.message
                      : 'Kunde inte skapa kokboken.'
                  )
                )
                .finally(() => setCreatingFirstBook(false));
            }}
            className="mx-auto mt-4 flex max-w-xs flex-col gap-2"
          >
            <input
              type="text"
              value={firstBookName}
              onChange={(e) => setFirstBookName(e.target.value)}
              placeholder="T.ex. Familjen Svenssons recept"
              className="h-11 rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
            {firstBookError && (
              <p className="text-[13px] font-medium text-[var(--warn-text)]">
                {firstBookError}
              </p>
            )}
            <button
              type="submit"
              disabled={creatingFirstBook || !firstBookName.trim()}
              className="h-11 rounded-full bg-[var(--acc)] px-5 text-[15px] font-semibold text-[var(--acc-ink)] disabled:opacity-50"
            >
              {creatingFirstBook ? 'Skapar...' : 'Skapa kokbok'}
            </button>
          </form>
        </div>
      ) : !loading && filtered.length > 0 ? (
        <div className="mt-2.5 flex flex-col gap-2.5 px-5">
          {filtered.map((recipe) => {
            const totalMinutes =
              (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0) || null;
            const initials = getInitials(recipe.title);
            const meta = metaMap[recipe.id] ?? EMPTY_RECIPE_META;
            const myTried = Boolean(meta.userStates[userEmailKey]?.tried);
            const lastCookedText = formatRelativeCookedDate(meta.lastCookedAt);

            return (
              <Link
                key={recipe.id}
                to={`/recept/${recipe.id}`}
                className="linne-shadow flex gap-3.5 rounded-[20px] bg-[var(--surface)] p-2.5 text-left transition-colors hover:bg-[var(--surface2)]/40"
              >
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-[14px] bg-[var(--surface2)]">
                  {recipe.image_url ? (
                    <img
                      src={recipe.image_url}
                      alt={recipe.title}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="font-serif-editorial flex h-[60px] w-[60px] items-center justify-center rounded-full border-[1.5px] border-[var(--line2)] text-[22px] italic text-[var(--muted)]">
                        {initials}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 pr-1">
                  <h2 className="font-serif-editorial text-[20px] leading-[1.18] font-medium text-[var(--ink)]">
                    {recipe.title}
                  </h2>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-[var(--muted)]">
                    <span>{recipe.category}</span>
                    {totalMinutes !== null && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Clock size={14} />
                        {totalMinutes} min
                      </span>
                    )}
                    {meta.averageRating !== null && (
                      <span className="inline-flex items-center gap-1 font-bold text-[var(--ink)] whitespace-nowrap">
                        <Star size={14} className="fill-[var(--acc)] text-[var(--acc)]" />
                        {formatRatingSv(meta.averageRating)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--muted)]">
                    {myTried && (
                      <span className="inline-flex h-[22px] items-center gap-1 rounded-full bg-[var(--herb-soft)] px-2 text-[12px] font-bold text-[var(--herb-text)]">
                        <Check size={11} strokeWidth={3} />
                        Provat
                      </span>
                    )}
                    <span>{lastCookedText}</span>
                  </div>
                </div>
              </Link>
            );
          })}

          {isLiveSupabase && query.trim().length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setScope('global');
                setFilterOpen(false);
              }}
              className="mt-1 inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[14px] font-semibold text-[var(--acc-text)] transition-colors hover:bg-[var(--surface2)]"
            >
              <Globe size={15} />
              <span>Sök ”{query.trim()}” bland alla globala recept</span>
              <ArrowRight size={15} />
            </button>
          )}
        </div>
      ) : !loading ? (
        <div className="mx-5 mt-6 rounded-[22px] border-[1.5px] border-dashed border-[var(--line2)] px-5 py-8 text-center">
          <div className="font-serif-editorial text-[22px] text-[var(--ink)]">
            {recipes.length === 0
              ? 'Inga recept inlagda än'
              : 'Inga recept matchade filtret'}
          </div>
          {recipes.length === 0 ? (
            <Link
              to="/recept/nytt"
              className="mt-3 inline-flex h-11 items-center rounded-full bg-[var(--acc)] px-5 text-[15px] font-semibold text-[var(--acc-ink)]"
            >
              Lägg till första receptet
            </Link>
          ) : (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={clearAllFilters}
                className="h-11 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-5 text-[15px] font-semibold text-[var(--ink)]"
              >
                Rensa filter och sökning
              </button>
              {isLiveSupabase && query.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setScope('global');
                    setFilterOpen(false);
                  }}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[var(--acc)] px-5 text-[15px] font-semibold text-[var(--acc-ink)]"
                >
                  <Globe size={15} />
                  <span>Sök ”{query.trim()}” globalt</span>
                  <ArrowRight size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      ) : null}
      </>
      )}

      {fridgeOpen && (
        <FridgeSearchModal onClose={() => setFridgeOpen(false)} />
      )}
    </div>
  );
}
