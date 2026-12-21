import { describe, expect, it } from 'vitest';
import { SEED_RECIPES } from '@/data/seedRecipes';
import {
  buildExportFilename,
  buildFamilyExportPayload,
  parseFamilyBackupJson,
} from './exportData';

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

  it('tolkar JSON-backup, upptäcker dubbletter och avvisar ogiltig JSON', () => {
    const backup = JSON.stringify({
      app: 'Baards recept',
      version: '1.0',
      recipes: [
        SEED_RECIPES[0],
        {
          title: 'Helt nytt recept',
          category: 'Huvudrätt',
          servings: 4,
          ingredients: [{ quantity: '2,5', unit: 'dl', item: 'mjölk' }],
          steps: [{ instruction: 'Blanda ihop.' }],
        },
        { invalid: true },
      ],
    });

    const preview = parseFamilyBackupJson(backup, SEED_RECIPES);
    expect(preview.totalCount).toBe(2);
    expect(preview.duplicateTitles).toEqual([SEED_RECIPES[0].title]);
    expect(preview.newDrafts).toHaveLength(1);
    expect(preview.newDrafts[0].title).toBe('Helt nytt recept');
    expect(preview.newDrafts[0].ingredients[0].quantity).toBe(2.5);

    expect(() => parseFamilyBackupJson('inte-json', [])).toThrow();
    expect(() => parseFamilyBackupJson('{}', [])).toThrow();
  });
});
