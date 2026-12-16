export const SHOPPING_AISLES = [
  'Grönsaker & Frukt',
  'Mejeri',
  'Kött & Fisk',
  'Bröd & Bageri',
  'Skafferi',
  'Kryddor',
  'Fryst',
  'Övrigt',
] as const;

export type ShoppingAisle = (typeof SHOPPING_AISLES)[number];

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
