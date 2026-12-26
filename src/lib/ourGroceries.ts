import { formatShoppingItemLine } from '@/lib/shoppingMerge';
import {
  SHOPPING_AISLES,
  type ShoppingAisle,
  type ShoppingItem,
} from '@/types/shopping';

export const DEFAULT_OURGROCERIES_LIST_NAME = 'Handla';

export interface OurGroceriesList {
  id: string;
  name: string;
}

export interface OurGroceriesPayloadItem {
  value: string;
  category: ShoppingAisle;
}

export function resolveTargetOurGroceriesList(
  lists: OurGroceriesList[],
  preferredName?: string | null
): OurGroceriesList | null {
  if (lists.length === 0) return null;

  const trimmedPreferred = preferredName?.trim().toLowerCase();
  if (trimmedPreferred) {
    const preferredMatch = lists.find(
      (l) => l.name.trim().toLowerCase() === trimmedPreferred
    );
    if (preferredMatch) return preferredMatch;
  }

  const defaultLower = DEFAULT_OURGROCERIES_LIST_NAME.toLowerCase();
  const defaultMatch = lists.find(
    (l) => l.name.trim().toLowerCase() === defaultLower
  );
  if (defaultMatch) return defaultMatch;

  return lists[0];
}

export function buildOurGroceriesPayloadItems(
  items: ShoppingItem[]
): OurGroceriesPayloadItem[] {
  const unchecked = items.filter((it) => !it.checked);
  const out: OurGroceriesPayloadItem[] = [];

  for (const aisle of SHOPPING_AISLES) {
    for (const item of unchecked) {
      if (item.aisle === aisle) {
        const value = formatShoppingItemLine(item).trim();
        if (value) out.push({ value, category: aisle });
      }
    }
  }

  return out;
}

export function buildOurGroceriesItemLines(items: ShoppingItem[]): string[] {
  return buildOurGroceriesPayloadItems(items).map((entry) => entry.value);
}

export function maskEmailForDisplay(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local.slice(0, 1)}***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
}
