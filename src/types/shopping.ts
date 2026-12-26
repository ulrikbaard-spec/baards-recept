export const SHOPPING_AISLES = [
  '1 Diverse',
  '2 Kött o Pålägg',
  '3 Hygien',
  '4 Dryck',
  '5 Kryddor',
  '6 Frusen Mat',
  '7 Frukt o Grönsaker',
  '8 Torrvaror',
  '9 Mejeri',
  '10 Godis',
  '11 Bröd',
] as const;

export type DefaultShoppingAisle = (typeof SHOPPING_AISLES)[number];
export type ShoppingAisle = string;

export const LEGACY_AISLE_MAP: Record<string, DefaultShoppingAisle> = {
  Övrigt: '1 Diverse',
  Diverse: '1 Diverse',
  'Kött & Fisk': '2 Kött o Pålägg',
  Hygien: '3 Hygien',
  Dryck: '4 Dryck',
  Kryddor: '5 Kryddor',
  'Kryddor & såser': '5 Kryddor',
  Fryst: '6 Frusen Mat',
  'Grönsaker & Frukt': '7 Frukt o Grönsaker',
  'Frukt & grönt': '7 Frukt o Grönsaker',
  Skafferi: '8 Torrvaror',
  Mejeri: '9 Mejeri',
  'Mejeri & ägg': '9 Mejeri',
  Godis: '10 Godis',
  'Bröd & Bageri': '11 Bröd',
};

const CANONICAL_AISLE_PATTERNS: ReadonlyArray<{
  canonical: DefaultShoppingAisle;
  pattern: RegExp;
}> = [
  { canonical: '7 Frukt o Grönsaker', pattern: /frukt|grönt|grönsak/i },
  { canonical: '2 Kött o Pålägg', pattern: /kött|fisk|chark|pålägg|fågel/i },
  { canonical: '9 Mejeri', pattern: /mejeri|ägg|ost/i },
  { canonical: '11 Bröd', pattern: /bröd|bageri/i },
  { canonical: '8 Torrvaror', pattern: /torr|skafferi/i },
  { canonical: '5 Kryddor', pattern: /krydd|sås/i },
  { canonical: '6 Frusen Mat', pattern: /frys|frus/i },
  { canonical: '4 Dryck', pattern: /dryck/i },
  { canonical: '3 Hygien', pattern: /hygien|städ/i },
  { canonical: '10 Godis', pattern: /godis|snacks/i },
  { canonical: '1 Diverse', pattern: /övrigt|diverse/i },
];

export function resolveAisleForHousehold(
  canonicalAisle: string,
  householdAisles?: readonly string[]
): ShoppingAisle {
  if (!householdAisles || householdAisles.length === 0) {
    return normalizeShoppingAisle(canonicalAisle);
  }

  const trimmed = canonicalAisle.trim();
  const lower = trimmed.toLowerCase();
  const exact = householdAisles.find((a) => a.trim().toLowerCase() === lower);
  if (exact) return exact;

  const canonical = normalizeShoppingAisle(trimmed);
  const rule = CANONICAL_AISLE_PATTERNS.find((r) => r.canonical === canonical);
  if (rule) {
    const matched = householdAisles.find((a) => rule.pattern.test(a));
    if (matched) return matched;
  }

  const fallback = householdAisles.find((a) => /övrigt|diverse/i.test(a));
  return fallback ?? householdAisles[householdAisles.length - 1] ?? '1 Diverse';
}

export function normalizeShoppingAisle(
  raw: string | null | undefined,
  householdAisles?: readonly string[]
): ShoppingAisle {
  const clean = (raw ?? '').trim();

  if (householdAisles && householdAisles.length > 0) {
    const lower = clean.toLowerCase();
    const direct = householdAisles.find((a) => a.trim().toLowerCase() === lower);
    if (direct) return direct;
    const mapped =
      clean in LEGACY_AISLE_MAP ? LEGACY_AISLE_MAP[clean] : clean;
    return resolveAisleForHousehold(mapped, householdAisles);
  }

  if ((SHOPPING_AISLES as readonly string[]).includes(clean)) {
    return clean as DefaultShoppingAisle;
  }
  if (clean in LEGACY_AISLE_MAP) {
    return LEGACY_AISLE_MAP[clean];
  }
  const lower = clean.toLowerCase();
  const ciMatch = SHOPPING_AISLES.find((a) => a.toLowerCase() === lower);
  if (ciMatch) return ciMatch;
  return '1 Diverse';
}

export interface ShoppingItem {
  id: string;
  item: string;
  quantity: number | null;
  unit: string | null;
  aisle: ShoppingAisle;
  checked: boolean;
  checked_by_email: string | null;
  added_by_email: string | null;
  recipe_id: string | null;
  recipe_title: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewShoppingItemInput {
  item: string;
  quantity: number | null;
  unit: string | null;
  aisle?: ShoppingAisle;
  recipe_id?: string | null;
  recipe_title?: string | null;
}
