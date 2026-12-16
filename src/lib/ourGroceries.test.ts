import { describe, expect, it } from 'vitest';
import {
  buildOurGroceriesItemLines,
  DEFAULT_OURGROCERIES_LIST_NAME,
  resolveTargetOurGroceriesList,
} from '@/lib/ourGroceries';
import type { ShoppingItem } from '@/types/shopping';

describe('resolveTargetOurGroceriesList', () => {
  const lists = [
    { id: '1', name: 'Apoteket' },
    { id: '2', name: 'Handla' },
    { id: '3', name: 'Från Sverige' },
  ];

  it('defaults to Handla when no preference is given', () => {
    expect(DEFAULT_OURGROCERIES_LIST_NAME).toBe('Handla');
    expect(resolveTargetOurGroceriesList(lists)).toEqual({ id: '2', name: 'Handla' });
    expect(resolveTargetOurGroceriesList(lists, null)).toEqual({
      id: '2',
      name: 'Handla',
    });
  });

  it('matches preferred list case-insensitively and falls back to Handla then first', () => {
    expect(resolveTargetOurGroceriesList(lists, 'från sverige')).toEqual({
      id: '3',
      name: 'Från Sverige',
    });
    expect(resolveTargetOurGroceriesList(lists, 'Saknad lista')).toEqual({
      id: '2',
      name: 'Handla',
    });
    expect(resolveTargetOurGroceriesList([{ id: '9', name: 'Byggvaruhus' }], 'Saknad')).toEqual({
      id: '9',
      name: 'Byggvaruhus',
    });
    expect(resolveTargetOurGroceriesList([])).toBeNull();
  });
});

describe('buildOurGroceriesItemLines', () => {
  it('excludes checked items and orders unchecked lines by aisle', () => {
    const items: ShoppingItem[] = [
      {
        id: '1',
        item: 'vispgrädde',
        quantity: 3,
        unit: 'dl',
        aisle: 'Mejeri',
        checked: false,
        checked_by_email: null,
        added_by_email: null,
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T10:00:00Z',
        updated_at: '2026-12-16T10:00:00Z',
      },
      {
        id: '2',
        item: 'gul lök',
        quantity: 2,
        unit: 'st',
        aisle: 'Grönsaker & Frukt',
        checked: false,
        checked_by_email: null,
        added_by_email: null,
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T10:01:00Z',
        updated_at: '2026-12-16T10:01:00Z',
      },
      {
        id: '3',
        item: 'salt',
        quantity: 1,
        unit: 'tsk',
        aisle: 'Kryddor',
        checked: true,
        checked_by_email: 'ulrik@baard.se',
        added_by_email: null,
        recipe_id: null,
        recipe_title: null,
        created_at: '2026-12-16T10:02:00Z',
        updated_at: '2026-12-16T10:02:00Z',
      },
    ];

    expect(buildOurGroceriesItemLines(items)).toEqual([
      '2 st gul lök',
      '3 dl vispgrädde',
    ]);
  });
});
