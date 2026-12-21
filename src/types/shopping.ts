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

export type ShoppingAisle = (typeof SHOPPING_AISLES)[number];

export const LEGACY_AISLE_MAP: Record<string, ShoppingAisle> = {
  Övrigt: '1 Diverse',
  Diverse: '1 Diverse',
  'Kött & Fisk': '2 Kött o Pålägg',
  Hygien: '3 Hygien',
  Dryck: '4 Dryck',
  Kryddor: '5 Kryddor',
  Fryst: '6 Frusen Mat',
  'Grönsaker & Frukt': '7 Frukt o Grönsaker',
  Skafferi: '8 Torrvaror',
  Mejeri: '9 Mejeri',
  Godis: '10 Godis',
  'Bröd & Bageri': '11 Bröd',
};

export function normalizeShoppingAisle(raw: string | null | undefined): ShoppingAisle {
  const clean = (raw ?? '').trim();
  if ((SHOPPING_AISLES as readonly string[]).includes(clean)) {
    return clean as ShoppingAisle;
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
