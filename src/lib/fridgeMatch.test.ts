import { describe, expect, it } from 'vitest';
import type { Recipe } from '@/types/recipe';
import { matchRecipesByFridge, parseFridgeInput } from './fridgeMatch';

function makeRecipe(id: string, title: string, items: string[]): Recipe {
  return {
    id,
    title,
    category: 'Huvudrätt',
    tags: [],
    servings: 4,
    prep_minutes: 10,
    cook_minutes: 20,
    source_name: null,
    source_url: null,
    image_url: null,
    notes: null,
    ingredients: items.map((item, idx) => ({
      id: `${id}-${idx}`,
      group_name: null,
      quantity: 1,
      quantity_max: null,
      unit: null,
      item,
      note: null,
      sort_order: idx,
    })),
    steps: [],
    created_by: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  };
}

describe('fridgeMatch', () => {
  it('parses comma and newline separated fridge ingredients cleanly', () => {
    expect(parseFridgeInput('Kyckling, grädde\npurjolök, kyckling')).toEqual([
      'kyckling',
      'grädde',
      'purjolök',
    ]);
  });

  it('ranks recipes by most matches then fewest missing non-pantry items', () => {
    const recipes = [
      makeRecipe('r1', 'Kycklingpasta', ['kycklingfilé', 'vispgrädde', 'pasta', 'salt']),
      makeRecipe('r2', 'Kycklingsoppa', ['kyckling', 'grädde', 'purjolök', 'salt', 'peppar']),
      makeRecipe('r3', 'Fiskgryta', ['torsk', 'citron']),
    ];

    const results = matchRecipesByFridge(recipes, ['kyckling', 'grädde', 'purjolök']);
    expect(results.map((r) => r.recipe.id)).toEqual(['r2', 'r1']);
    expect(results[0].matchedItems).toHaveLength(3);
    expect(results[0].missingItems).toEqual([]);
    expect(results[1].matchedItems).toHaveLength(2);
    expect(results[1].missingItems).toEqual(['pasta']);
  });
});
