import { describe, expect, it } from 'vitest';
import {
  collectWeekIngredients,
  formatWeekRangeSv,
  getIsoWeekNumber,
  getMondayOfWeek,
  getWeekDays,
  pickDinnerSuggestions,
  shiftWeek,
  summarizeWeekWishes,
} from '@/lib/mealPlan';
import { EMPTY_RECIPE_META } from '@/lib/recipeMeta';
import type { MealPlanEntry, MealWish } from '@/types/mealPlan';
import type { Recipe, RecipeMetaSummary } from '@/types/recipe';

function makeRecipe(overrides: Partial<Recipe> & { id: string; title: string }): Recipe {
  return {
    category: 'Huvudrätt',
    tags: [],
    servings: 4,
    prep_minutes: 15,
    cook_minutes: 20,
    source_name: null,
    source_url: null,
    image_url: null,
    notes: null,
    ingredients: [
      {
        id: `${overrides.id}-ing-1`,
        group_name: null,
        quantity: 2,
        quantity_max: null,
        unit: 'dl',
        item: 'vispgrädde',
        note: null,
        sort_order: 0,
      },
    ],
    steps: [],
    created_by: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

describe('mealPlan week date helpers', () => {
  it('computes Monday of the week for Monday, Wednesday, Sunday, and year boundaries', () => {
    // 2026-12-14 är en måndag, 2026-12-16 onsdag, 2026-12-20 söndag
    expect(getMondayOfWeek(new Date(2026, 11, 14))).toBe('2026-12-14');
    expect(getMondayOfWeek(new Date(2026, 11, 16))).toBe('2026-12-14');
    expect(getMondayOfWeek(new Date(2026, 11, 20))).toBe('2026-12-14');
    // 2027-01-03 är söndag i veckan som börjar måndag 2026-12-28
    expect(getMondayOfWeek(new Date(2027, 0, 3))).toBe('2026-12-28');
  });

  it('shifts weeks and computes ISO week number and Swedish range labels', () => {
    expect(shiftWeek('2026-12-14', 1)).toBe('2026-12-21');
    expect(shiftWeek('2026-12-14', -1)).toBe('2026-12-07');
    expect(getIsoWeekNumber('2026-12-14')).toBe(51);
    expect(getIsoWeekNumber('2026-12-28')).toBe(53);

    expect(formatWeekRangeSv('2026-12-14')).toBe('14–20 dec');
    expect(formatWeekRangeSv('2026-12-28')).toBe('28 dec–3 jan');
  });

  it('builds 7 Swedish weekdays and marks today', () => {
    const days = getWeekDays('2026-12-14', new Date(2026, 11, 16));
    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({
      dayOfWeek: 0,
      shortName: 'Mån',
      fullName: 'Måndag',
      dateIso: '2026-12-14',
      dayLabel: '14 dec',
      isToday: false,
    });
    expect(days[2]).toMatchObject({
      dayOfWeek: 2,
      fullName: 'Onsdag',
      dateIso: '2026-12-16',
      isToday: true,
    });
  });
});

describe('pickDinnerSuggestions', () => {
  const quick = makeRecipe({ id: 'r1', title: 'Snabb pasta', prep_minutes: 10, cook_minutes: 15 });
  const slowFav = makeRecipe({ id: 'r2', title: 'Långkokt chili', prep_minutes: 20, cook_minutes: 90 });
  const untried = makeRecipe({ id: 'r3', title: 'Ny curry', prep_minutes: 15, cook_minutes: 25 });
  const recent = makeRecipe({ id: 'r4', title: 'Köttbullar', prep_minutes: 15, cook_minutes: 20 });
  const recipes = [quick, slowFav, untried, recent];

  const now = new Date('2026-12-16T12:00:00Z');
  const metaMap: Record<string, RecipeMetaSummary> = {
    r1: { ...EMPTY_RECIPE_META, averageRating: 3.5, cookCount: 1, lastCookedAt: '2026-11-01T18:00:00Z' },
    r2: { ...EMPTY_RECIPE_META, averageRating: 4.8, cookCount: 2, lastCookedAt: '2026-11-20T18:00:00Z' },
    r3: { ...EMPTY_RECIPE_META },
    r4: {
      ...EMPTY_RECIPE_META,
      averageRating: 4.5,
      cookCount: 1,
      lastCookedAt: '2026-12-14T18:00:00Z',
      userStates: {
        'ulrik@baard.se': {
          recipe_id: 'r4',
          user_email: 'ulrik@baard.se',
          rating: 5,
          tried: true,
          personal_note: null,
          updated_at: '2026-12-14T18:00:00Z',
        },
      },
    },
  };

  it('filters quick, favorites, not_recent, and untried modes accurately', () => {
    const fixedRng = () => 0.1;

    const quickRes = pickDinnerSuggestions({ recipes, metaMap, mode: 'quick', count: 5, rng: fixedRng, now });
    expect(quickRes.map((r) => r.id).sort()).toEqual(['r1', 'r4']);

    const favRes = pickDinnerSuggestions({ recipes, metaMap, mode: 'favorites', count: 5, rng: fixedRng, now });
    expect(favRes.map((r) => r.id).sort()).toEqual(['r2', 'r4']);

    const notRecentRes = pickDinnerSuggestions({ recipes, metaMap, mode: 'not_recent', count: 5, rng: fixedRng, now });
    expect(notRecentRes.map((r) => r.id).sort()).toEqual(['r1', 'r2', 'r3']);

    const untriedRes = pickDinnerSuggestions({ recipes, metaMap, mode: 'untried', count: 5, rng: fixedRng, now });
    expect(untriedRes.map((r) => r.id)).toEqual(['r3']);
  });

  it('excludes already-planned recipes when enough candidates remain', () => {
    const picked = pickDinnerSuggestions({
      recipes,
      metaMap,
      mode: 'all',
      excludeRecipeIds: new Set(['r4']),
      count: 3,
      rng: () => 0.5,
      now,
    });
    expect(picked).toHaveLength(3);
    expect(picked.some((r) => r.id === 'r4')).toBe(false);
  });
});

describe('collectWeekIngredients & summarizeWeekWishes', () => {
  it('scales recipe ingredients and ignores custom text entries', () => {
    const pasta = makeRecipe({ id: 'r1', title: 'Pasta', servings: 4 });
    const soup = makeRecipe({ id: 'r2', title: 'Soppa', servings: 2 });
    const recipesById = new Map<string, Recipe>([
      ['r1', pasta],
      ['r2', soup],
    ]);

    const entries: MealPlanEntry[] = [
      {
        id: 'e1',
        week_start: '2026-12-14',
        day_of_week: 0,
        recipe_id: 'r1',
        custom_title: null,
        servings: 6,
        note: null,
        added_by_email: 'ulrik@baard.se',
        created_at: '2026-12-14T10:00:00Z',
        updated_at: '2026-12-14T10:00:00Z',
      },
      {
        id: 'e2',
        week_start: '2026-12-14',
        day_of_week: 1,
        recipe_id: null,
        custom_title: 'Rester',
        servings: 4,
        note: null,
        added_by_email: 'maria@baard.se',
        created_at: '2026-12-14T10:05:00Z',
        updated_at: '2026-12-14T10:05:00Z',
      },
      {
        id: 'e3',
        week_start: '2026-12-14',
        day_of_week: 2,
        recipe_id: 'r2',
        custom_title: null,
        servings: 4,
        note: null,
        added_by_email: 'oscar@baard.se',
        created_at: '2026-12-14T10:10:00Z',
        updated_at: '2026-12-14T10:10:00Z',
      },
    ];

    const collected = collectWeekIngredients(entries, recipesById);
    expect(collected.recipeCount).toBe(2);
    expect(collected.inputs).toEqual([
      { item: 'vispgrädde', quantity: 3, unit: 'dl', recipe_id: 'r1', recipe_title: 'Pasta' },
      { item: 'vispgrädde', quantity: 4, unit: 'dl', recipe_id: 'r2', recipe_title: 'Soppa' },
    ]);
  });

  it('summarizes wishes sorted by votes descending and skips deleted recipes', () => {
    const r1 = makeRecipe({ id: 'r1', title: 'Tacos' });
    const r2 = makeRecipe({ id: 'r2', title: 'Ramen' });
    const recipesById = new Map<string, Recipe>([
      ['r1', r1],
      ['r2', r2],
    ]);

    const wishes: MealWish[] = [
      { id: 'w1', week_start: '2026-12-14', recipe_id: 'r1', user_email: 'oscar@baard.se', created_at: '2026-12-14T10:00:00Z' },
      { id: 'w2', week_start: '2026-12-14', recipe_id: 'r1', user_email: 'wilma@baard.se', created_at: '2026-12-14T11:00:00Z' },
      { id: 'w3', week_start: '2026-12-14', recipe_id: 'r2', user_email: 'maria@baard.se', created_at: '2026-12-14T12:00:00Z' },
      { id: 'w4', week_start: '2026-12-14', recipe_id: 'missing', user_email: 'ulrik@baard.se', created_at: '2026-12-14T13:00:00Z' },
    ];

    const summary = summarizeWeekWishes(wishes, recipesById);
    expect(summary).toHaveLength(2);
    expect(summary[0]).toMatchObject({
      recipeId: 'r1',
      voteCount: 2,
      voterEmails: ['oscar@baard.se', 'wilma@baard.se'],
    });
    expect(summary[1]).toMatchObject({
      recipeId: 'r2',
      voteCount: 1,
      voterEmails: ['maria@baard.se'],
    });
  });
});
