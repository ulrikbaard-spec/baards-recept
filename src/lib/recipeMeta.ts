import type { RecipeCategory } from '@/config/family';
import type {
  CookLogEntry,
  Recipe,
  RecipeMetaSummary,
  RecipeSortOption,
  RecipeUserState,
  TriedFilterOption,
} from '@/types/recipe';

export const EMPTY_RECIPE_META: RecipeMetaSummary = {
  averageRating: null,
  ratingCount: 0,
  userStates: {},
  cookLogs: [],
  lastCookedAt: null,
  cookCount: 0,
};

export function buildRecipeMetaMap(
  states: RecipeUserState[],
  logs: CookLogEntry[]
): Record<string, RecipeMetaSummary> {
  const map: Record<string, RecipeMetaSummary> = {};

  const ensureEntry = (recipeId: string): RecipeMetaSummary => {
    if (!map[recipeId]) {
      map[recipeId] = {
        averageRating: null,
        ratingCount: 0,
        userStates: {},
        cookLogs: [],
        lastCookedAt: null,
        cookCount: 0,
      };
    }
    return map[recipeId];
  };

  for (const st of states) {
    const entry = ensureEntry(st.recipe_id);
    entry.userStates[st.user_email.toLowerCase()] = st;
  }

  for (const log of logs) {
    const entry = ensureEntry(log.recipe_id);
    entry.cookLogs.push(log);
  }

  for (const entry of Object.values(map)) {
    const ratings = Object.values(entry.userStates)
      .map((s) => s.rating)
      .filter((r): r is number => typeof r === 'number' && r >= 1 && r <= 5);

    if (ratings.length > 0) {
      const sum = ratings.reduce((acc, val) => acc + val, 0);
      entry.averageRating = Math.round((sum / ratings.length) * 10) / 10;
      entry.ratingCount = ratings.length;
    }

    entry.cookLogs.sort(
      (a, b) => new Date(b.cooked_at).getTime() - new Date(a.cooked_at).getTime()
    );
    entry.cookCount = entry.cookLogs.length;
    entry.lastCookedAt = entry.cookLogs[0]?.cooked_at ?? null;
  }

  return map;
}

export function formatRelativeCookedDate(
  isoDate: string | null,
  now: Date = new Date()
): string {
  if (!isoDate) return 'Ej lagad än';
  const cooked = new Date(isoDate);
  if (Number.isNaN(cooked.getTime())) return 'Ej lagad än';

  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfCooked = new Date(
    cooked.getFullYear(),
    cooked.getMonth(),
    cooked.getDate()
  );

  const diffDays = Math.max(
    0,
    Math.round((startOfNow.getTime() - startOfCooked.getTime()) / 86_400_000)
  );

  if (diffDays === 0) return 'Idag';
  if (diffDays === 1) return 'Igår';
  if (diffDays < 14) return `${diffDays} dgr sedan`;
  if (diffDays < 60) {
    const weeks = Math.round(diffDays / 7);
    return `${weeks} v sedan`;
  }
  const months = Math.max(2, Math.round(diffDays / 30));
  return `${months} mån sedan`;
}

const MONTHS_SHORT_SV = [
  'jan',
  'feb',
  'mar',
  'apr',
  'maj',
  'jun',
  'jul',
  'aug',
  'sep',
  'okt',
  'nov',
  'dec',
] as const;

export function getLocalDateInputValue(
  offsetDays = 0,
  now: Date = new Date()
): string {
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offsetDays
  );
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildCookedAtIsoFromDate(
  dateIso: string,
  now: Date = new Date()
): string {
  const todayIso = getLocalDateInputValue(0, now);
  if (dateIso.trim() === todayIso) {
    return now.toISOString();
  }
  const match = dateIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return now.toISOString();
  }
  const [, y, m, d] = match;
  return new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0).toISOString();
}

export function formatShortCookedDateSv(
  dateIso: string,
  now: Date = new Date()
): string {
  const clean = dateIso.trim();
  if (clean === getLocalDateInputValue(0, now)) return 'idag';
  if (clean === getLocalDateInputValue(-1, now)) return 'igår';
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return clean;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthLabel = MONTHS_SHORT_SV[monthIdx] ?? '';
  return year === now.getFullYear()
    ? `${day} ${monthLabel}`
    : `${day} ${monthLabel} ${year}`;
}

export function formatRatingSv(rating: number | null): string {
  if (rating === null || !Number.isFinite(rating)) return '–';
  return rating.toFixed(1).replace('.', ',');
}

export interface FilterAndSortParams {
  recipes: Recipe[];
  metaMap: Record<string, RecipeMetaSummary>;
  currentUserEmail: string | null;
  query: string;
  category: 'Alla' | RecipeCategory;
  triedFilter: TriedFilterOption;
  minRating: number | null;
  selectedTags: string[];
  sortBy: RecipeSortOption;
}

export function filterAndSortRecipes(params: FilterAndSortParams): Recipe[] {
  const trimmedQuery = params.query.trim().toLowerCase();
  const userKey = params.currentUserEmail?.toLowerCase() ?? null;

  const filtered = params.recipes.filter((recipe) => {
    if (params.category !== 'Alla' && recipe.category !== params.category) {
      return false;
    }

    const meta = params.metaMap[recipe.id] ?? EMPTY_RECIPE_META;
    const myState = userKey ? meta.userStates[userKey] : undefined;
    const isTried = Boolean(myState?.tried);

    if (params.triedFilter === 'tried' && !isTried) return false;
    if (params.triedFilter === 'untried' && isTried) return false;

    if (params.minRating !== null) {
      if (meta.averageRating === null || meta.averageRating < params.minRating) {
        return false;
      }
    }

    if (params.selectedTags.length > 0) {
      const recipeTagsLower = new Set(recipe.tags.map((t) => t.toLowerCase()));
      for (const wanted of params.selectedTags) {
        if (!recipeTagsLower.has(wanted.toLowerCase())) {
          return false;
        }
      }
    }

    if (trimmedQuery) {
      const inTitle = recipe.title.toLowerCase().includes(trimmedQuery);
      const inTags = recipe.tags.some((t) => t.toLowerCase().includes(trimmedQuery));
      const inIngredients = recipe.ingredients.some((i) =>
        i.item.toLowerCase().includes(trimmedQuery)
      );
      const inSource = (recipe.source_name ?? '').toLowerCase().includes(trimmedQuery);
      if (!inTitle && !inTags && !inIngredients && !inSource) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];

  sorted.sort((a, b) => {
    const metaA = params.metaMap[a.id] ?? EMPTY_RECIPE_META;
    const metaB = params.metaMap[b.id] ?? EMPTY_RECIPE_META;

    if (params.sortBy === 'title') {
      return a.title.localeCompare(b.title, 'sv');
    }

    if (params.sortBy === 'rating') {
      const rA = metaA.averageRating ?? -1;
      const rB = metaB.averageRating ?? -1;
      if (rB !== rA) return rB - rA;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }

    if (params.sortBy === 'lastCooked') {
      const tA = metaA.lastCookedAt ? new Date(metaA.lastCookedAt).getTime() : -1;
      const tB = metaB.lastCookedAt ? new Date(metaB.lastCookedAt).getTime() : -1;
      if (tB !== tA) return tB - tA;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }

    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  return sorted;
}
