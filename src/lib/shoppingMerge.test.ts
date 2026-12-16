import { describe, expect, it } from 'vitest';
import type { ShoppingItem } from '@/types/shopping';
import {
  classifyAisle,
  formatOurGroceriesText,
  planShoppingMerge,
} from './shoppingMerge';

describe('shoppingMerge', () => {
  it('kategoriserar varor till svenska butiksavdelningar och respekterar cache', () => {
    expect(classifyAisle('Färsk koriander')).toBe('Grönsaker & Frukt');
    expect(classifyAisle('Vispgrädde')).toBe('Mejeri');
    expect(classifyAisle('Kycklingfilé')).toBe('Kött & Fisk');
    expect(classifyAisle('Formbröd')).toBe('Bröd & Bageri');
    expect(classifyAisle('Rigatoni')).toBe('Skafferi');
    expect(classifyAisle('Svartpeppar')).toBe('Kryddor');
    expect(classifyAisle('Fryst bladspenat')).toBe('Fryst');
    expect(
      classifyAisle('Specialvara', { specialvara: 'Mejeri' })
    ).toBe('Mejeri');
  });

  it('slår ihop samma vara med matchande eller kompatibla metriska mått', () => {
    const existing: ShoppingItem[] = [
      {
        id: '1',
        item: 'vitlök',
        quantity: 2,
        unit: 'klyftor',
        aisle: 'Grönsaker & Frukt',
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
        aisle: 'Mejeri',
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
        aisle: 'Mejeri',
        checked: true, // Redan avbockad ska aldrig ändras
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

  it('formaterar ren text för OurGroceries utan avbockade varor', () => {
    const items: ShoppingItem[] = [
      {
        id: '1',
        item: 'Pasta',
        quantity: 500,
        unit: 'g',
        aisle: 'Skafferi',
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
        aisle: 'Grönsaker & Frukt',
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
        aisle: 'Kryddor',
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
