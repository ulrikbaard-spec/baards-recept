import { describe, expect, it } from 'vitest';
import { normalizeShoppingAisle, type ShoppingItem } from '@/types/shopping';
import {
  classifyAisle,
  formatOurGroceriesText,
  planShoppingMerge,
} from './shoppingMerge';

describe('shoppingMerge', () => {
  it('kategoriserar varor till Ulriks 11 OurGroceries-kategorier och respekterar cache/legacy', () => {
    expect(classifyAisle('Färsk koriander')).toBe('7 Frukt o Grönsaker');
    expect(classifyAisle('Vispgrädde')).toBe('9 Mejeri');
    expect(classifyAisle('Kycklingfilé')).toBe('2 Kött o Pålägg');
    expect(classifyAisle('Baguette')).toBe('11 Bröd');
    expect(classifyAisle('Rigatoni')).toBe('8 Torrvaror');
    expect(classifyAisle('Svartpeppar')).toBe('5 Kryddor');
    expect(classifyAisle('Oliver')).toBe('5 Kryddor');
    expect(classifyAisle('Frusen spenat')).toBe('6 Frusen Mat');
    expect(classifyAisle('Soppåsar')).toBe('3 Hygien');
    expect(classifyAisle('Whiskey')).toBe('4 Dryck');
    expect(classifyAisle('Halstabletter')).toBe('10 Godis');
    expect(classifyAisle('Okänd pryl')).toBe('1 Diverse');
    expect(
      classifyAisle('Specialvara', { specialvara: '9 Mejeri' })
    ).toBe('9 Mejeri');

    expect(normalizeShoppingAisle('Mejeri')).toBe('9 Mejeri');
    expect(normalizeShoppingAisle('Grönsaker & Frukt')).toBe('7 Frukt o Grönsaker');
    expect(normalizeShoppingAisle('Övrigt')).toBe('1 Diverse');
  });

  it('slår ihop samma vara med matchande eller kompatibla metriska mått', () => {
    const existing: ShoppingItem[] = [
      {
        id: '1',
        item: 'vitlök',
        quantity: 2,
        unit: 'klyftor',
        aisle: '7 Frukt o Grönsaker',
        checked: false,
        checked_by_email: null,
        added_by_email: 'ulrik@baard.se',
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
      {
        id: '2',
        item: 'vispgrädde',
        quantity: 2,
        unit: 'dl',
        aisle: '9 Mejeri',
        checked: false,
        checked_by_email: null,
        added_by_email: 'ulrik@baard.se',
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
      {
        id: '3',
        item: 'smör',
        quantity: 600,
        unit: 'g',
        aisle: '9 Mejeri',
        checked: true,
        checked_by_email: 'maria@baard.se',
        added_by_email: 'maria@baard.se',
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
    ];

    const plan = planShoppingMerge(existing, [
      { item: 'vitlök', quantity: 1, unit: 'klyfta' },
      { item: 'vispgrädde', quantity: 50, unit: 'ml' },
      { item: 'smör', quantity: 100, unit: 'g' },
      { item: 'tomat', quantity: 200, unit: 'g' },
      { item: 'tomat', quantity: 2, unit: 'st' },
      { item: 'tomat', quantity: 1, unit: 'st' },
    ]);

    expect(plan.toUpdate).toEqual([
      { id: '1', quantity: 3, unit: 'klyftor' },
      { id: '2', quantity: 2.5, unit: 'dl' },
    ]);

    expect(plan.toInsert).toHaveLength(3);
    expect(plan.toInsert[0]).toMatchObject({ item: 'smör', quantity: 100, unit: 'g' });
    expect(plan.toInsert[1]).toMatchObject({ item: 'tomat', quantity: 200, unit: 'g' });
    expect(plan.toInsert[2]).toMatchObject({ item: 'tomat', quantity: 3, unit: 'st' });
  });

  it('formaterar ren text för OurGroceries sorterad efter OurGroceries-ordningen', () => {
    const items: ShoppingItem[] = [
      {
        id: '1',
        item: 'Pasta',
        quantity: 500,
        unit: 'g',
        aisle: '8 Torrvaror',
        checked: false,
        checked_by_email: null,
        added_by_email: null,
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
      {
        id: '2',
        item: 'Avokado',
        quantity: 2,
        unit: 'st',
        aisle: '7 Frukt o Grönsaker',
        checked: false,
        checked_by_email: null,
        added_by_email: null,
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
      {
        id: '3',
        item: 'Salt',
        quantity: null,
        unit: null,
        aisle: '5 Kryddor',
        checked: true,
        checked_by_email: 'ulrik@baard.se',
        added_by_email: null,
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
    ];

    expect(formatOurGroceriesText(items)).toBe('2 st Avokado\n500 g Pasta');
  });
});
