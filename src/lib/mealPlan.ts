import { scaleIngredient } from '@/lib/scaling';
import type {
  DinnerSuggestionMode,
  MealPlanEntry,
  MealWish,
  WeekDayInfo,
  WishSummary,
} from '@/types/mealPlan';
import type { Recipe, RecipeMetaSummary } from '@/types/recipe';
import type { NewShoppingItemInput } from '@/types/shopping';

const DAY_NAMES_SHORT = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'] as const;
const DAY_NAMES_FULL = [
  'Måndag',
  'Tisdag',
  'Onsdag',
  'Torsdag',
  'Fredag',
  'Lördag',
  'Söndag',
] as const;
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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseLocalIsoDate(iso: string): Date {
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return new Date();
  }
  const [, y, m, d] = match;
  return new Date(Number(y), Number(m) - 1, Number(d));
}

export function getMondayOfWeek(date: Date = new Date()): string {
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = local.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  local.setDate(local.getDate() + offset);
  return formatLocalIsoDate(local);
}

export function shiftWeek(weekStart: string, deltaWeeks: number): string {
  const base = parseLocalIsoDate(weekStart);
  const shifted = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + deltaWeeks * 7
  );
  return formatLocalIsoDate(shifted);
}

export function getIsoWeekNumber(weekStart: string): number {
  const d = parseLocalIsoDate(weekStart);
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  return Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function getWeekDays(
  weekStart: string,
  today: Date = new Date()
): WeekDayInfo[] {
  const start = parseLocalIsoDate(weekStart);
  const todayIso = formatLocalIsoDate(today);

  return Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx);
    const dateIso = formatLocalIsoDate(d);
    const monthShort = MONTHS_SHORT_SV[d.getMonth()] ?? '';
    return {
      dayOfWeek: idx,
      shortName: DAY_NAMES_SHORT[idx],
      fullName: DAY_NAMES_FULL[idx],
      dateIso,
      dayLabel: `${d.getDate()} ${monthShort}`,
      isToday: dateIso === todayIso,
    };
  });
}

export function formatWeekRangeSv(weekStart: string): string {
  const start = parseLocalIsoDate(weekStart);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const startMonth = MONTHS_SHORT_SV[start.getMonth()] ?? '';
  const endMonth = MONTHS_SHORT_SV[end.getMonth()] ?? '';

  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${endMonth}`;
  }
  return `${start.getDate()} ${startMonth}–${end.getDate()} ${endMonth}`;
}

export function getRecipeTotalMinutes(recipe: Recipe): number | null {
  const prep = recipe.prep_minutes ?? 0;
  const cook = recipe.cook_minutes ?? 0;
  const total = prep + cook;
  return total > 0 ? total : null;
}

function shuffleWithRng<T>(list: T[], rng: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pickDinnerSuggestions(params: {
  recipes: Recipe[];
  metaMap: Record<string, RecipeMetaSummary>;
  mode: DinnerSuggestionMode;
  excludeRecipeIds?: Set<string>;
  count?: number;
  rng?: () => number;
  now?: Date;
}): Recipe[] {
  const {
    recipes,
    metaMap,
    mode,
    excludeRecipeIds = new Set<string>(),
    count = 3,
    rng = Math.random,
    now = new Date(),
  } = params;

  if (recipes.length === 0) return [];

  let pool: Recipe[];

  if (mode === 'quick') {
    pool = recipes.filter((r) => {
      const total = getRecipeTotalMinutes(r);
      return total !== null && total <= 35;
    });
    if (pool.length === 0) {
      pool = recipes.filter((r) => {
        const total = getRecipeTotalMinutes(r);
        return total !== null && total <= 45;
      });
    }
  } else if (mode === 'favorites') {
    pool = recipes.filter((r) => {
      const meta = metaMap[r.id];
      return meta?.averageRating !== null && meta?.averageRating !== undefined && meta.averageRating >= 4;
    });
  } else if (mode === 'not_recent') {
    const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
    const cutoff = now.getTime() - fourteenDaysMs;
    pool = recipes.filter((r) => {
      const meta = metaMap[r.id];
      if (!meta?.lastCookedAt) return true;
      const cookedMs = new Date(meta.lastCookedAt).getTime();
      return Number.isNaN(cookedMs) || cookedMs < cutoff;
    });
  } else if (mode === 'untried') {
    pool = recipes.filter((r) => {
      const meta = metaMap[r.id];
      if (!meta) return true;
      if (meta.cookCount > 0) return false;
      const anyTried = Object.values(meta.userStates).some((s) => s.tried);
      return !anyTried;
    });
  } else {
    const mains = recipes.filter((r) => r.category === 'Huvudrätt');
    pool = mains.length >= count ? mains : recipes;
  }

  if (pool.length === 0) {
    return [];
  }

  const notExcluded = pool.filter((r) => !excludeRecipeIds.has(r.id));
  if (notExcluded.length >= count) {
    return shuffleWithRng(notExcluded, rng).slice(0, count);
  }

  if (notExcluded.length > 0 && notExcluded.length < pool.length) {
    const excludedCandidates = shuffleWithRng(
      pool.filter((r) => excludeRecipeIds.has(r.id)),
      rng
    );
    return [...shuffleWithRng(notExcluded, rng), ...excludedCandidates].slice(0, count);
  }

  return shuffleWithRng(pool, rng).slice(0, count);
}

export function collectWeekIngredients(
  entries: MealPlanEntry[],
  recipesById: Map<string, Recipe>
): { inputs: NewShoppingItemInput[]; recipeCount: number } {
  const inputs: NewShoppingItemInput[] = [];
  let recipeCount = 0;

  for (const entry of entries) {
    if (!entry.recipe_id) continue;
    const recipe = recipesById.get(entry.recipe_id);
    if (!recipe) continue;

    recipeCount += 1;
    for (const ing of recipe.ingredients) {
      const scaled = scaleIngredient(ing, recipe.servings, entry.servings);
      inputs.push({
        item: ing.item,
        quantity: scaled.quantity,
        unit: ing.unit,
        recipe_id: recipe.id,
        recipe_title: recipe.title,
      });
    }
  }

  return { inputs, recipeCount };
}

export function summarizeWeekWishes(
  wishes: MealWish[],
  recipesById: Map<string, Recipe>
): WishSummary[] {
  const grouped = new Map<
    string,
    { recipe: Recipe; voterEmails: Set<string>; latestCreatedAt: string }
  >();

  for (const wish of wishes) {
    const recipe = recipesById.get(wish.recipe_id);
    if (!recipe) continue;

    const email = wish.user_email.trim().toLowerCase();
    const existing = grouped.get(wish.recipe_id);
    if (!existing) {
      grouped.set(wish.recipe_id, {
        recipe,
        voterEmails: new Set(email ? [email] : []),
        latestCreatedAt: wish.created_at,
      });
    } else {
      if (email) existing.voterEmails.add(email);
      if (wish.created_at > existing.latestCreatedAt) {
        existing.latestCreatedAt = wish.created_at;
      }
    }
  }

  return Array.from(grouped.entries())
    .map(([recipeId, data]) => {
      const voterEmails = Array.from(data.voterEmails);
      return {
        recipeId,
        recipe: data.recipe,
        voterEmails,
        voteCount: voterEmails.length,
        latestCreatedAt: data.latestCreatedAt,
      };
    })
    .sort((a, b) => {
      if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
      return b.latestCreatedAt.localeCompare(a.latestCreatedAt);
    });
}
