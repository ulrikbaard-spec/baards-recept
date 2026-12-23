import { mapCategoryToSwedish } from '@/lib/recipeParser';
import { normalizeTags } from '@/lib/recipeTools';
import type { Recipe, RecipeDraft, RecipeMetaSummary } from '@/types/recipe';
import type { ShoppingItem } from '@/types/shopping';

export interface ParsedBackupPreview {
  totalCount: number;
  newDrafts: RecipeDraft[];
  duplicateTitles: string[];
  allDrafts: RecipeDraft[];
}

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

function toFiniteNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const num = Number(value.trim().replace(',', '.'));
    if (Number.isFinite(num)) return num;
  }
  return null;
}

function sanitizeBackupRecipe(raw: unknown): RecipeDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!title) return null;

  const rawIngredients = Array.isArray(obj.ingredients) ? obj.ingredients : [];
  const ingredients: RecipeDraft['ingredients'] = rawIngredients
    .map((entry, idx) => {
      if (!entry || typeof entry !== 'object') return null;
      const ing = entry as Record<string, unknown>;
      const item = typeof ing.item === 'string' ? ing.item.trim() : '';
      if (!item) return null;
      return {
        group_name:
          typeof ing.group_name === 'string' && ing.group_name.trim()
            ? ing.group_name.trim()
            : null,
        quantity: toFiniteNumberOrNull(ing.quantity),
        quantity_max: toFiniteNumberOrNull(ing.quantity_max),
        unit:
          typeof ing.unit === 'string' && ing.unit.trim() ? ing.unit.trim() : null,
        item,
        note:
          typeof ing.note === 'string' && ing.note.trim() ? ing.note.trim() : null,
        original_text:
          typeof ing.original_text === 'string' ? ing.original_text : null,
        sort_order: idx,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const rawSteps = Array.isArray(obj.steps) ? obj.steps : [];
  const steps: RecipeDraft['steps'] = rawSteps
    .map((entry, idx) => {
      if (!entry || typeof entry !== 'object') return null;
      const step = entry as Record<string, unknown>;
      const instruction =
        typeof step.instruction === 'string' ? step.instruction.trim() : '';
      if (!instruction) return null;
      const dur = toFiniteNumberOrNull(step.duration_minutes);
      return {
        step_number: idx + 1,
        instruction,
        duration_minutes: dur !== null && dur >= 0 ? Math.round(dur) : null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const rawServings = toFiniteNumberOrNull(obj.servings);
  const rawDisplayServings = toFiniteNumberOrNull(obj.display_servings);
  const prep = toFiniteNumberOrNull(obj.prep_minutes);
  const cook = toFiniteNumberOrNull(obj.cook_minutes);

  return {
    title,
    category: mapCategoryToSwedish(obj.category, title),
    tags: Array.isArray(obj.tags)
      ? normalizeTags(obj.tags.filter((t): t is string => typeof t === 'string'))
      : [],
    servings:
      rawServings !== null ? Math.min(20, Math.max(1, Math.round(rawServings))) : 4,
    display_servings:
      rawDisplayServings !== null && Math.round(rawDisplayServings) !== 4
        ? Math.min(24, Math.max(1, Math.round(rawDisplayServings)))
        : null,
    prep_minutes: prep !== null && prep >= 0 ? Math.round(prep) : null,
    cook_minutes: cook !== null && cook >= 0 ? Math.round(cook) : null,
    source_name:
      typeof obj.source_name === 'string' && obj.source_name.trim()
        ? obj.source_name.trim()
        : null,
    source_url:
      typeof obj.source_url === 'string' && obj.source_url.trim()
        ? obj.source_url.trim()
        : null,
    image_url:
      typeof obj.image_url === 'string' && obj.image_url.trim()
        ? obj.image_url.trim()
        : null,
    image_path: null,
    notes:
      typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : null,
    ingredients,
    steps,
  };
}

export function parseFamilyBackupJson(
  rawJson: string,
  existingRecipes: Recipe[]
): ParsedBackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Filen är inte en giltig JSON-fil.');
  }

  let rawList: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Record<string, unknown>).recipes)
  ) {
    rawList = (parsed as Record<string, unknown>).recipes as unknown[];
  }

  if (!rawList) {
    throw new Error(
      'JSON-filen saknar en lista med recept (förväntade en säkerhetskopia från Baards recept).'
    );
  }

  const allDrafts = rawList
    .map(sanitizeBackupRecipe)
    .filter((d): d is RecipeDraft => d !== null);

  if (allDrafts.length === 0) {
    throw new Error('Inga giltiga recept hittades i säkerhetskopian.');
  }

  const existingTitleSet = new Set(
    existingRecipes.map((r) => r.title.trim().toLowerCase())
  );

  const newDrafts: RecipeDraft[] = [];
  const duplicateTitles: string[] = [];

  for (const draft of allDrafts) {
    const key = draft.title.trim().toLowerCase();
    if (existingTitleSet.has(key)) {
      duplicateTitles.push(draft.title);
    } else {
      newDrafts.push(draft);
      existingTitleSet.add(key);
    }
  }

  return {
    totalCount: allDrafts.length,
    newDrafts,
    duplicateTitles,
    allDrafts,
  };
}
