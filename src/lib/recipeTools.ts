import {
  convertTemperatureInText,
  formatScaledIngredient,
  type UnitSystem,
} from '@/lib/units';
import type { Recipe, RecipeDraft, RecipeIngredient, RecipeStep } from '@/types/recipe';

const MONTHS_SHORT_SV = [
  'jan',
  'feb',
  'mar',
  'apr',
  'maj',
  'jun',
  'jul',
  'aug',
  'sep',
  'okt',
  'nov',
  'dec',
] as const;

export function moveArrayItem<T>(
  list: readonly T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (list.length <= 1) return [...list];
  const clampedFrom = Math.max(0, Math.min(list.length - 1, fromIndex));
  const clampedTo = Math.max(0, Math.min(list.length - 1, toIndex));
  if (clampedFrom === clampedTo) return [...list];

  const next = [...list];
  const [moved] = next.splice(clampedFrom, 1);
  next.splice(clampedTo, 0, moved);
  return next;
}

export function formatCookLogDateSv(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  const day = d.getDate();
  const month = MONTHS_SHORT_SV[d.getMonth()] ?? '';
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLocaleLowerCase('sv-SE');
}

export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const cleaned = normalizeTag(tag);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
  }
  return result;
}

export function formatRecipeShareText(params: {
  title: string;
  servings: number;
  originalServings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  unitSystem: UnitSystem;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  notes: string | null;
  sourceUrl: string | null;
  recipeUrl?: string | null;
}): string {
  const lines: string[] = [];
  lines.push(params.title.trim());

  const totalMinutes =
    (params.prepMinutes ?? 0) + (params.cookMinutes ?? 0) || null;
  const metaParts = [`${params.servings} ${params.servings === 1 ? 'portion' : 'portioner'}`];
  if (totalMinutes !== null) metaParts.push(`${totalMinutes} min`);
  lines.push(metaParts.join(' · '));

  lines.push('');
  lines.push('Ingredienser:');

  let lastGroup: string | null = null;
  for (const ing of params.ingredients) {
    const groupTitle = ing.group_name?.trim() || null;
    if (groupTitle && groupTitle !== lastGroup) {
      lines.push(`\n${groupTitle}:`);
    }
    lastGroup = groupTitle;

    const formatted = formatScaledIngredient(
      ing,
      params.originalServings,
      params.servings,
      params.unitSystem
    );
    const amountParts: string[] = [];
    if (formatted.amountText) {
      amountParts.push(
        formatted.approx ? `≈${formatted.amountText}` : formatted.amountText
      );
    }
    if (formatted.unitText) amountParts.push(formatted.unitText);

    const amountPrefix = amountParts.length > 0 ? `${amountParts.join(' ')} ` : '';
    const noteSuffix = ing.note?.trim() ? `, ${ing.note.trim()}` : '';
    lines.push(`- ${amountPrefix}${ing.item.trim()}${noteSuffix}`);
  }

  if (params.steps.length > 0) {
    lines.push('');
    lines.push('Gör så här:');
    for (const step of params.steps) {
      const text = convertTemperatureInText(
        step.instruction.trim(),
        params.unitSystem
      );
      lines.push(`${step.step_number}. ${text}`);
    }
  }

  if (params.notes?.trim()) {
    lines.push('');
    lines.push(`Anteckningar: ${params.notes.trim()}`);
  }

  if (params.sourceUrl?.trim()) {
    lines.push('');
    lines.push(`Källa: ${params.sourceUrl.trim()}`);
  }

  if (params.recipeUrl?.trim()) {
    lines.push('');
    lines.push(`Öppna receptet: ${params.recipeUrl.trim()}`);
  }

  return lines.join('\n').trim();
}

export function buildCopyDraftFromRecipe(recipe: Recipe): RecipeDraft {
  return {
    title: recipe.title.trim(),
    category: recipe.category,
    tags: normalizeTags(recipe.tags),
    servings: recipe.servings,
    display_servings:
      typeof recipe.display_servings === 'number' ? recipe.display_servings : null,
    prep_minutes: recipe.prep_minutes,
    cook_minutes: recipe.cook_minutes,
    source_name: recipe.source_name,
    source_url: recipe.source_url,
    image_url: recipe.image_path ? null : recipe.image_url,
    image_path: null,
    notes: recipe.notes,
    is_global: false,
    origin_recipe_id: recipe.origin_recipe_id ?? recipe.id,
    ingredients: recipe.ingredients.map((ing, idx) => ({
      group_name: ing.group_name,
      quantity: ing.quantity,
      quantity_max: ing.quantity_max,
      unit: ing.unit,
      item: ing.item,
      note: ing.note,
      original_text: ing.original_text ?? null,
      sort_order: idx,
    })),
    steps: recipe.steps.map((step, idx) => ({
      step_number: idx + 1,
      instruction: step.instruction,
      duration_minutes: step.duration_minutes,
    })),
  };
}
