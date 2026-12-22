import { describe, expect, it } from 'vitest';
import {
  formatCookLogDateSv,
  formatRecipeShareText,
  moveArrayItem,
  normalizeTag,
  normalizeTags,
} from './recipeTools';

describe('recipeTools', () => {
  it('flyttar element upp och ner utan att mutera originalet', () => {
    const original = ['A', 'B', 'C'];
    expect(moveArrayItem(original, 1, 0)).toEqual(['B', 'A', 'C']);
    expect(moveArrayItem(original, 0, 2)).toEqual(['B', 'C', 'A']);
    expect(moveArrayItem(original, 0, -3)).toEqual(['A', 'B', 'C']);
    expect(moveArrayItem(original, 2, 10)).toEqual(['A', 'B', 'C']);
    expect(original).toEqual(['A', 'B', 'C']);
  });

  it('formaterar svensk delningstext med skalade mängder, grupper och steg', () => {
    const text = formatRecipeShareText({
      title: 'Krämig pasta',
      servings: 6,
      originalServings: 4,
      prepMinutes: 10,
      cookMinutes: 20,
      unitSystem: 'metric',
      ingredients: [
        {
          id: 'i1',
          group_name: 'Pasta',
          quantity: 400,
          quantity_max: null,
          unit: 'g',
          item: 'pasta',
          note: null,
          sort_order: 0,
        },
        {
          id: 'i2',
          group_name: 'Sås',
          quantity: 2,
          quantity_max: null,
          unit: 'dl',
          item: 'grädde',
          note: 'visp',
          sort_order: 1,
        },
      ],
      steps: [
        {
          id: 's1',
          step_number: 1,
          instruction: 'Värm ugnen till 200 °C och koka pastan.',
          duration_minutes: 10,
        },
      ],
      notes: 'Servera direkt.',
      sourceUrl: 'https://example.com/pasta',
      recipeUrl: 'https://ulrikbaard-spec.github.io/baards-recept/recept/123',
    });

    expect(text).toContain('Krämig pasta');
    expect(text).toContain('6 portioner · 30 min');
    expect(text).toContain('Pasta:');
    expect(text).toContain('- 600 g pasta');
    expect(text).toContain('Sås:');
    expect(text).toContain('- 3 dl grädde, visp');
    expect(text).toContain('1. Värm ugnen till 200 °C och koka pastan.');
    expect(text).toContain('Anteckningar: Servera direkt.');
    expect(text).toContain('Källa: https://example.com/pasta');
    expect(text).toContain(
      'Öppna receptet: https://ulrikbaard-spec.github.io/baards-recept/recept/123'
    );

    const usText = formatRecipeShareText({
      title: 'Ugnskyckling',
      servings: 4,
      originalServings: 4,
      prepMinutes: null,
      cookMinutes: 30,
      unitSystem: 'us',
      ingredients: [],
      steps: [
        {
          id: 's1',
          step_number: 1,
          instruction: 'Grädda i 200 °C.',
          duration_minutes: 30,
        },
      ],
      notes: null,
      sourceUrl: null,
    });
    expect(usText).toContain('°F');
  });

  it('formaterar loggdatum på svenska', () => {
    expect(formatCookLogDateSv('2026-12-15T12:00:00Z')).toBe('15 dec 2026');
    expect(formatCookLogDateSv('inte-ett-datum')).toBe('inte-ett-datum');
  });

  it('normaliserar taggar till gemener och tar bort dubbletter', () => {
    expect(normalizeTag('  CHOKLAD  ')).toBe('choklad');
    expect(normalizeTag('Comfort   Food')).toBe('comfort food');
    expect(
      normalizeTags(['Choklad', 'choklad', '  JUL ', 'jul', '', '  ', 'Pasta', 'pasta'])
    ).toEqual(['choklad', 'jul', 'pasta']);
  });
});
