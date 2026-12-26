import { describe, expect, it } from 'vitest';
import {
  areRecipesDuplicate,
  deduplicateGlobalCandidates,
  normalizeSourceUrl,
  type GlobalDedupCandidate,
} from '@/lib/globalRecipes';

function makeCandidate(
  overrides: Partial<GlobalDedupCandidate> & Pick<GlobalDedupCandidate, 'id' | 'household_id' | 'title'>
): GlobalDedupCandidate {
  return {
    origin_recipe_id: null,
    source_url: null,
    has_image: false,
    ingredient_items: ['mjöl', 'ägg', 'mjölk'],
    step_count: 3,
    has_notes: false,
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

describe('globalRecipes deduplication', () => {
  it('normalizes source URLs by removing www, trailing slash, and tracking params', () => {
    expect(
      normalizeSourceUrl('https://www.Arla.se/recept/kycklingpasta/?utm_source=ig&fbclid=123#top')
    ).toBe('arla.se/recept/kycklingpasta');

    expect(
      normalizeSourceUrl('http://arla.se/recept/kycklingpasta?b=2&utm_medium=email&a=1')
    ).toBe('arla.se/recept/kycklingpasta?a=1&b=2');

    expect(normalizeSourceUrl('inte en länk')).toBeNull();
    expect(normalizeSourceUrl('')).toBeNull();
  });

  it('merges duplicates by lineage (Rule A)', () => {
    const original = makeCandidate({
      id: 'orig-1',
      household_id: 'hh-a',
      title: 'Gulaschsoppa',
      ingredient_items: ['nötkött', 'paprika'],
    });
    const copy = makeCandidate({
      id: 'copy-2',
      household_id: 'hh-b',
      origin_recipe_id: 'orig-1',
      title: 'Min gulaschsoppa',
      ingredient_items: ['högrev', 'lök', 'potatis'],
    });
    expect(areRecipesDuplicate(original, copy)).toBe(true);
  });

  it('merges duplicates by normalized source URL (Rule B)', () => {
    const a = makeCandidate({
      id: 'r1',
      household_id: 'hh-a',
      title: 'Kycklingpasta',
      source_url: 'https://www.arla.se/recept/italiensk-kycklingpasta/?utm_source=x',
    });
    const b = makeCandidate({
      id: 'r2',
      household_id: 'hh-b',
      title: 'Italiensk kycklingpasta',
      source_url: 'https://arla.se/recept/italiensk-kycklingpasta/',
    });
    expect(areRecipesDuplicate(a, b)).toBe(true);
  });

  it('merges identical title + >=80% ingredients, but keeps distinct variants separate (Rule C)', () => {
    const meatballA = makeCandidate({
      id: 'm1',
      household_id: 'hh-a',
      title: 'Köttbullar',
      ingredient_items: ['blandfärs', 'ströbröd', 'mjölk', 'ägg', 'gul lök'],
    });
    const meatballCopy = makeCandidate({
      id: 'm2',
      household_id: 'hh-b',
      title: 'Köttbullar!',
      ingredient_items: ['Blandfärs', 'Ströbröd', 'Mjölk', 'Ägg', 'Gul lök'],
    });
    const meatballVariant = makeCandidate({
      id: 'm3',
      household_id: 'hh-c',
      title: 'Köttbullar',
      ingredient_items: ['älgfärs', 'grädde', 'potatis', 'kryddpeppar', 'dill'],
    });

    expect(areRecipesDuplicate(meatballA, meatballCopy)).toBe(true);
    expect(areRecipesDuplicate(meatballA, meatballVariant)).toBe(false);
  });

  it('picks own recipe first, otherwise prefers image and completeness, and counts unique households anonymously', () => {
    const otherNoImg = makeCandidate({
      id: 'g-1',
      household_id: 'hh-other-1',
      title: 'Lasagne',
      source_url: 'https://ica.se/recept/lasagne',
      has_image: false,
      ingredient_items: ['färs', 'pasta'],
      step_count: 2,
    });
    const otherWithImg = makeCandidate({
      id: 'g-2',
      household_id: 'hh-other-2',
      title: 'Lasagne',
      source_url: 'https://www.ica.se/recept/lasagne/',
      has_image: true,
      ingredient_items: ['färs', 'pasta', 'ost'],
      step_count: 4,
    });

    const groupsWithoutMine = deduplicateGlobalCandidates(
      [otherNoImg, otherWithImg],
      [],
      'hh-me'
    );
    expect(groupsWithoutMine).toHaveLength(1);
    expect(groupsWithoutMine[0].winner.id).toBe('g-2');
    expect(groupsWithoutMine[0].in_my_cookbook).toBe(false);
    expect(groupsWithoutMine[0].duplicate_count).toBe(2);

    // Om användaren har en egen (även privat!) kopia ska den markeras som in_my_cookbook
    const myPrivateCopy = makeCandidate({
      id: 'my-priv-1',
      household_id: 'hh-me',
      origin_recipe_id: 'g-1',
      title: 'Lasagne (min)',
      ingredient_items: ['färs', 'pasta'],
    });
    const groupsWithPrivateMine = deduplicateGlobalCandidates(
      [otherNoImg, otherWithImg],
      [myPrivateCopy],
      'hh-me'
    );
    expect(groupsWithPrivateMine).toHaveLength(1);
    expect(groupsWithPrivateMine[0].in_my_cookbook).toBe(true);
    expect(groupsWithPrivateMine[0].my_recipe_id).toBe('my-priv-1');
    expect(groupsWithPrivateMine[0].duplicate_count).toBe(3);

    // Om användarens egen också är global vinner den alltid
    const groupsWithGlobalMine = deduplicateGlobalCandidates(
      [otherNoImg, otherWithImg, myPrivateCopy],
      [myPrivateCopy],
      'hh-me'
    );
    expect(groupsWithGlobalMine).toHaveLength(1);
    expect(groupsWithGlobalMine[0].winner.id).toBe('my-priv-1');
    expect(groupsWithGlobalMine[0].in_my_cookbook).toBe(true);
  });
});
