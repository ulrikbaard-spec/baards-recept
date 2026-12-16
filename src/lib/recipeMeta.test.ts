import { describe, expect, it } from 'vitest';
import { SEED_RECIPES } from '@/data/seedRecipes';
import type { CookLogEntry, RecipeUserState } from '@/types/recipe';
import {
  buildCookedAtIsoFromDate,
  buildRecipeMetaMap,
  filterAndSortRecipes,
  formatRatingSv,
  formatRelativeCookedDate,
  formatShortCookedDateSv,
  getLocalDateInputValue,
} from './recipeMeta';

describe('recipeMeta', () => {
  const sampleStates: RecipeUserState[] = [
    {
      recipe_id: 'kladdkaka',
      user_email: 'ulrik@baard.se',
      rating: 5,
      tried: true,
      personal_note: 'Perfekt efter 16 min',
      updated_at: '2026-12-10T10:00:00Z',
    },
    {
      recipe_id: 'kladdkaka',
      user_email: 'maria@baard.se',
      rating: 4,
      tried: true,
      personal_note: null,
      updated_at: '2026-12-11T10:00:00Z',
    },
    {
      recipe_id: 'toast-skagen',
      user_email: 'maria@baard.se',
      rating: 5,
      tried: false,
      personal_note: null,
      updated_at: '2026-12-12T10:00:00Z',
    },
  ];

  const sampleLogs: CookLogEntry[] = [
    {
      id: 'log-1',
      recipe_id: 'kladdkaka',
      cooked_by_email: 'maria@baard.se',
      cooked_at: '2026-12-01T18:00:00Z',
    },
    {
      id: 'log-2',
      recipe_id: 'kladdkaka',
      cooked_by_email: 'ulrik@baard.se',
      cooked_at: '2026-12-15T18:00:00Z',
    },
    {
      id: 'log-3',
      recipe_id: 'pasta-kyckling-soltorkad',
      cooked_by_email: 'oscar@baard.se',
      cooked_at: '2026-12-16T12:00:00Z',
    },
  ];

  it('aggregerar familjebetyg per användare utan att skriva över och beräknar snitt', () => {
    const map = buildRecipeMetaMap(sampleStates, sampleLogs);
    const kladd = map['kladdkaka'];

    expect(kladd.ratingCount).toBe(2);
    expect(kladd.averageRating).toBe(4.5);
    expect(formatRatingSv(kladd.averageRating)).toBe('4,5');
    expect(kladd.userStates['ulrik@baard.se'].rating).toBe(5);
    expect(kladd.userStates['maria@baard.se'].rating).toBe(4);
    expect(kladd.cookCount).toBe(2);
    expect(kladd.lastCookedAt).toBe('2026-12-15T18:00:00Z');
  });

  it('formaterar relativa matlagningsdatum på svenska', () => {
    const now = new Date('2026-12-16T15:00:00Z');
    expect(formatRelativeCookedDate(null, now)).toBe('Ej lagad än');
    expect(formatRelativeCookedDate('2026-12-16T08:00:00Z', now)).toBe('Idag');
    expect(formatRelativeCookedDate('2026-12-15T18:00:00Z', now)).toBe('Igår');
    expect(formatRelativeCookedDate('2026-12-11T12:00:00Z', now)).toBe('5 dgr sedan');
    expect(formatRelativeCookedDate('2026-11-25T12:00:00Z', now)).toBe('3 v sedan');
    expect(formatRelativeCookedDate('2026-10-01T12:00:00Z', now)).toBe('3 mån sedan');
  });

  it('filtrerar på provat, minimibetyg, taggar och sorterar korrekt', () => {
    const map = buildRecipeMetaMap(sampleStates, sampleLogs);

    const byRating = filterAndSortRecipes({
      recipes: SEED_RECIPES,
      metaMap: map,
      currentUserEmail: 'ulrik@baard.se',
      query: '',
      category: 'Alla',
      triedFilter: 'all',
      minRating: 4,
      selectedTags: [],
      sortBy: 'rating',
    });
    expect(byRating.map((r) => r.id)).toEqual(['toast-skagen', 'kladdkaka']);

    const onlyTriedByUlrik = filterAndSortRecipes({
      recipes: SEED_RECIPES,
      metaMap: map,
      currentUserEmail: 'ulrik@baard.se',
      query: '',
      category: 'Alla',
      triedFilter: 'tried',
      minRating: null,
      selectedTags: [],
      sortBy: 'title',
    });
    expect(onlyTriedByUlrik.map((r) => r.id)).toEqual(['kladdkaka']);

    const byLastCooked = filterAndSortRecipes({
      recipes: SEED_RECIPES,
      metaMap: map,
      currentUserEmail: 'ulrik@baard.se',
      query: '',
      category: 'Alla',
      triedFilter: 'all',
      minRating: null,
      selectedTags: [],
      sortBy: 'lastCooked',
    });
    expect(byLastCooked[0].id).toBe('pasta-kyckling-soltorkad');
    expect(byLastCooked[1].id).toBe('kladdkaka');

    const byTag = filterAndSortRecipes({
      recipes: SEED_RECIPES,
      metaMap: map,
      currentUserEmail: 'ulrik@baard.se',
      query: '',
      category: 'Alla',
      triedFilter: 'all',
      minRating: null,
      selectedTags: ['Pasta'],
      sortBy: 'newest',
    });
    expect(byTag.map((r) => r.id)).toEqual(['pasta-kyckling-soltorkad']);
  });

  it('hanterar valfritt matlagningsdatum (idag, igår och tidigare datum)', () => {
    const now = new Date(2026, 11, 16, 15, 30, 0);
    expect(getLocalDateInputValue(0, now)).toBe('2026-12-16');
    expect(getLocalDateInputValue(-1, now)).toBe('2026-12-15');

    expect(buildCookedAtIsoFromDate('2026-12-16', now)).toBe(now.toISOString());

    const yesterdayIso = buildCookedAtIsoFromDate('2026-12-15', now);
    expect(formatRelativeCookedDate(yesterdayIso, now)).toBe('Igår');

    const earlierIso = buildCookedAtIsoFromDate('2026-12-11', now);
    expect(formatRelativeCookedDate(earlierIso, now)).toBe('5 dgr sedan');

    expect(formatShortCookedDateSv('2026-12-16', now)).toBe('idag');
    expect(formatShortCookedDateSv('2026-12-15', now)).toBe('igår');
    expect(formatShortCookedDateSv('2026-12-12', now)).toBe('12 dec');
    expect(formatShortCookedDateSv('2025-11-04', now)).toBe('4 nov 2025');
  });
});
