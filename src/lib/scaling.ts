import type { RecipeIngredient } from '@/types/recipe';

const EGG_WORDS = new Set([
  'ägg',
  'äggula',
  'äggulor',
  'äggvita',
  'äggvitor',
  'egg',
  'eggs',
  'egg yolk',
  'egg white',
]);

const EGG_COUNT_UNITS = new Set(['', 'st', 'pcs', 'pc']);

const UNICODE_FRACTIONS: Array<{ decimal: number; glyph: string }> = [
  { decimal: 0.25, glyph: '¼' },
  { decimal: 1 / 3, glyph: '⅓' },
  { decimal: 0.5, glyph: '½' },
  { decimal: 2 / 3, glyph: '⅔' },
  { decimal: 0.75, glyph: '¾' },
];

export const DEFAULT_DISPLAY_SERVINGS = 4;

export function getDefaultDisplayServings(
  displayServings: number | null | undefined
): number {
  if (
    typeof displayServings === 'number' &&
    Number.isFinite(displayServings) &&
    displayServings >= 1
  ) {
    return Math.min(24, Math.max(1, Math.round(displayServings)));
  }
  return DEFAULT_DISPLAY_SERVINGS;
}

export function isEggItem(item: string): boolean {
  const normalized = item.trim().toLowerCase();
  if (EGG_WORDS.has(normalized)) return true;
  const firstWord = normalized.split(/[\s,]+/)[0] ?? '';
  return EGG_WORDS.has(firstWord);
}

export function scaleValue(
  value: number,
  originalServings: number,
  targetServings: number
): number {
  const safeOriginal = originalServings > 0 ? originalServings : 4;
  const safeTarget = targetServings > 0 ? targetServings : 4;
  return (value * safeTarget) / safeOriginal;
}

export function roundEggQuantity(value: number): { value: number; approx: boolean } {
  if (value <= 0) return { value: 0, approx: false };
  const rounded = Math.max(0.5, Math.round(value * 2) / 2);
  const approx = Math.abs(rounded - value) > 0.01;
  return { value: rounded, approx };
}

export function formatQuantity(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';

  if (value >= 150) {
    return String(Math.round(value / 5) * 5);
  }

  if (value >= 20) {
    return String(Math.round(value));
  }

  if (value >= 10) {
    const halfRounded = Math.round(value * 2) / 2;
    const whole = Math.floor(halfRounded);
    const frac = halfRounded - whole;
    if (frac === 0.5) return `${whole}½`;
    return String(whole);
  }

  const whole = Math.floor(value);
  const frac = value - whole;

  if (frac < 0.04) {
    return String(whole);
  }
  if (frac > 0.96) {
    return String(whole + 1);
  }

  for (const entry of UNICODE_FRACTIONS) {
    if (Math.abs(frac - entry.decimal) <= 0.03) {
      return whole > 0 ? `${whole}${entry.glyph}` : entry.glyph;
    }
  }

  const roundedOneDecimal = Math.round(value * 10) / 10;
  if (Number.isInteger(roundedOneDecimal)) {
    return String(roundedOneDecimal);
  }
  return roundedOneDecimal.toFixed(1).replace('.', ',');
}

function parseSingleNumber(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(',', '.')
    .replace('¼', '.25')
    .replace('½', '.5')
    .replace('¾', '.75')
    .replace('⅓', '.333')
    .replace('⅔', '.667');

  if (!cleaned) return null;

  // Hantera enkla bråktal som "1/2" eller "1 1/2"
  const mixedMatch = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (den !== 0) return whole + num / den;
  }

  const fracMatch = cleaned.match(/^(\d+)\/(\d+)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (den !== 0) return num / den;
  }

  // Om t.ex. "1.5" blev "1 .5" efter unicode-ersättning
  const compact = cleaned.replace(/^(\d+)\s+\.(\d+)$/, '$1.$2');
  const parsed = Number(compact);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function parseQuantityInput(raw: string): {
  quantity: number | null;
  quantity_max: number | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { quantity: null, quantity_max: null };
  }

  const rangeParts = trimmed.split(/\s*[–-]\s*/);
  if (rangeParts.length === 2) {
    const min = parseSingleNumber(rangeParts[0]);
    const max = parseSingleNumber(rangeParts[1]);
    if (min !== null && max !== null && max >= min) {
      return { quantity: min, quantity_max: max };
    }
  }

  return {
    quantity: parseSingleNumber(trimmed),
    quantity_max: null,
  };
}

export function formatEditableQuantity(
  quantity: number | null,
  quantityMax: number | null
): string {
  if (quantity === null) return '';
  const minText = String(quantity).replace('.', ',');
  if (quantityMax !== null) {
    const maxText = String(quantityMax).replace('.', ',');
    return `${minText}–${maxText}`;
  }
  return minText;
}

export function scaleIngredient(
  ingredient: Pick<RecipeIngredient, 'quantity' | 'quantity_max' | 'unit' | 'item'>,
  originalServings: number,
  targetServings: number
): { quantity: number | null; quantityMax: number | null; approx: boolean } {
  if (ingredient.quantity === null) {
    return { quantity: null, quantityMax: null, approx: false };
  }

  const scaledMin = scaleValue(ingredient.quantity, originalServings, targetServings);
  const scaledMax =
    ingredient.quantity_max !== null
      ? scaleValue(ingredient.quantity_max, originalServings, targetServings)
      : null;

  const normalizedUnit = (ingredient.unit ?? '').trim().toLowerCase();
  if (isEggItem(ingredient.item) && EGG_COUNT_UNITS.has(normalizedUnit)) {
    const roundedMin = roundEggQuantity(scaledMin);
    const roundedMax = scaledMax !== null ? roundEggQuantity(scaledMax) : null;
    return {
      quantity: roundedMin.value,
      quantityMax: roundedMax ? roundedMax.value : null,
      approx: roundedMin.approx || Boolean(roundedMax?.approx),
    };
  }

  return {
    quantity: scaledMin,
    quantityMax: scaledMax,
    approx: false,
  };
}
