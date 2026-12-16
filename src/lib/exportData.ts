import type { Recipe, RecipeMetaSummary } from '@/types/recipe';
import type { ShoppingItem } from '@/types/shopping';

export interface FamilyExportPayload {
  app: 'Baards recept';
  version: '1.0';
  exportedAt: string;
  exportedBy: string | null;
  counts: {
    recipes: number;
    shoppingItems: number;
    totalCookedEvents: number;
  };
  recipes: Recipe[];
  ratingsAndCookLog: Record<string, RecipeMetaSummary>;
  shoppingItems: ShoppingItem[];
}

export function buildExportFilename(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `baards-recept-backup-${y}-${m}-${d}.json`;
}

export function buildFamilyExportPayload(params: {
  recipes: Recipe[];
  metaMap: Record<string, RecipeMetaSummary>;
  shoppingItems: ShoppingItem[];
  exportedBy: string | null;
}): FamilyExportPayload {
  const totalCookedEvents = Object.values(params.metaMap).reduce(
    (sum, m) => sum + m.cookCount,
    0
  );

  return {
    app: 'Baards recept',
    version: '1.0',
    exportedAt: new Date().toISOString(),
    exportedBy: params.exportedBy,
    counts: {
      recipes: params.recipes.length,
      shoppingItems: params.shoppingItems.length,
      totalCookedEvents,
    },
    recipes: params.recipes,
    ratingsAndCookLog: params.metaMap,
    shoppingItems: params.shoppingItems,
  };
}

export function downloadJsonExport(
  payload: FamilyExportPayload,
  filename: string = buildExportFilename()
): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
