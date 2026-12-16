import { formatShoppingItemLine } from '@/lib/shoppingMerge';
import { SHOPPING_AISLES, type ShoppingItem } from '@/types/shopping';

export const DEFAULT_OURGROCERIES_LIST_NAME = 'Handla';

export interface OurGroceriesList {
  id: string;
  name: string;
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

export function buildOurGroceriesItemLines(items: ShoppingItem[]): string[] {
  const unchecked = items.filter((it) => !it.checked);
  const lines: string[] = [];

  for (const aisle of SHOPPING_AISLES) {
    for (const item of unchecked) {
      if (item.aisle === aisle) {
        const line = formatShoppingItemLine(item).trim();
        if (line) lines.push(line);
      }
    }
  }

  return lines;
}
