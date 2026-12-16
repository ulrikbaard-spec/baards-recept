import { describe, expect, it } from 'vitest';
import { SEED_RECIPES } from '@/data/seedRecipes';
import { buildExportFilename, buildFamilyExportPayload } from './exportData';

describe('exportData', () => {
  it('skapar korrekt filnamn med datum', () => {
    const filename = buildExportFilename(new Date('2026-12-16T10:00:00Z'));
    expect(filename).toBe('baards-recept-backup-2026-12-16.json');
  });

  it('sammanställer fullständig säkerhetskopia med räkneverk', () => {
    const payload = buildFamilyExportPayload({
      recipes: SEED_RECIPES,
      metaMap: {
        kladdkaka: {
          averageRating: 5,
          ratingCount: 1,
          userStates: {},
          cookLogs: [
            {
              id: 'log-1',
              recipe_id: 'kladdkaka',
              cooked_by_email: 'ulrik@baard.se',
              cooked_at: '2026-12-16T10:00:00Z',
            },
          ],
          lastCookedAt: '2026-12-16T10:00:00Z',
          cookCount: 1,
        },
      },
      shoppingItems: [],
      exportedBy: 'ulrik@baard.se',
    });

    expect(payload.app).toBe('Baards recept');
    expect(payload.version).toBe('1.0');
    expect(payload.counts).toEqual({
      recipes: SEED_RECIPES.length,
      shoppingItems: 0,
      totalCookedEvents: 1,
    });
    expect(payload.exportedBy).toBe('ulrik@baard.se');
  });
});
