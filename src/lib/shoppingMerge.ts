import { formatQuantity } from '@/lib/scaling';
import { convertAmount } from '@/lib/units';
import {
  SHOPPING_AISLES,
  type NewShoppingItemInput,
  type ShoppingAisle,
  type ShoppingItem,
} from '@/types/shopping';

function swedishWordPattern(words: string): RegExp {
  return new RegExp(`(^|[^a-zåäöé])(${words})(?=$|[^a-zåäöé])`, 'i');
}

const AISLE_KEYWORDS: Array<{ aisle: ShoppingAisle; pattern: RegExp }> = [
  {
    aisle: 'Fryst',
    pattern: swedishWordPattern('fryst|frysta|glass|ärter|edamame|frysta bär'),
  },
  {
    aisle: 'Bröd & Bageri',
    pattern: swedishWordPattern(
      'bröd|formbröd|toast|baguette|tortilla|pitabröd|korvbröd|hamburgerbröd|croissant|fralla'
    ),
  },
  {
    aisle: 'Kött & Fisk',
    pattern: swedishWordPattern(
      'kyckling|kycklingfilé|kycklingbröstfilé|köttfärs|nötfärs|fläsk|fläskfilé|bacon|skinka|korv|biff|entrecote|lax|laxfilé|torsk|räkor|handskalade räkor|löjrom|tonfisk|sill|kalkon|lamm'
    ),
  },
  {
    aisle: 'Mejeri',
    pattern: swedishWordPattern(
      'mjölk|grädde|vispgrädde|mellangrädde|matlagningsgrädde|smör|margarin|ost|parmesan|mozzarella|feta|halloumi|cheddar|crème fraîche|creme fraiche|gräddfil|yoghurt|kvarg|fil|ägg|majonnäs'
    ),
  },
  {
    aisle: 'Grönsaker & Frukt',
    pattern: swedishWordPattern(
      'lök|rödlök|gul lök|purjolök|vitlök|sötpotatis|potatis|morot|morötter|tomat|tomater|körsbärstomat|gurka|paprika|broccoli|spenat|bladspenat|rucola|sallad|avokado|citron|citronsaft|lime|äpple|banan|bär|persilja|dill|färsk dill|koriander|basilika|ingefära|champinjon|champinjoner|svamp|squash|zucchini|aubergine|selleri|kål|majs|blåbär'
    ),
  },
  {
    aisle: 'Kryddor',
    pattern: swedishWordPattern(
      'salt|peppar|svartpeppar|vitpeppar|kanel|kardemumma|oregano|timjan|rosmarin|paprikapulver|curry|spiskummin|gurkmeja|chili|chiliflakes|vaniljsocker|bakpulver|bikarbonat|buljong|fond|pepparrot'
    ),
  },
  {
    aisle: 'Skafferi',
    pattern: swedishWordPattern(
      'pasta|spaghetti|tagliatelle|rigatoni|penne|makaroner|ris|quinoa|couscous|mjöl|vetemjöl|grahamsmjöl|havregryn|socker|strösocker|florsocker|sirap|honung|kakao|choklad|olja|olivolja|rapsolja|vinäger|soja|tahini|soltorkade tomater|krossade tomater|kokosmjölk|bönor|linser|kikärtor|nötter|mandel|sesam|senap|ketchup|vatten'
    ),
  },
];

const UNIT_SINGULAR_MAP: Record<string, string> = {
  klyfta: 'klyfta',
  klyftor: 'klyfta',
  burk: 'burk',
  burkar: 'burk',
  skiva: 'skiva',
  skivor: 'skiva',
  knippe: 'knippe',
  knippen: 'knippe',
  förp: 'förp',
  paket: 'pkt',
  pkt: 'pkt',
  styck: 'st',
  stycken: 'st',
  st: 'st',
  gram: 'g',
  g: 'g',
  nypa: 'nypa',
  nypor: 'nypa',
};

const METRIC_VOLUME_ML: Record<string, number> = {
  krm: 1,
  tsk: 5,
  msk: 15,
  ml: 1,
  cl: 10,
  dl: 100,
  l: 1000,
};

const METRIC_WEIGHT_G: Record<string, number> = {
  g: 1,
  hg: 100,
  kg: 1000,
};

export function normalizeItemKey(name: string): string {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeUnitForMerge(unit: string | null): string {
  const clean = (unit ?? '').trim().toLowerCase();
  if (!clean) return '';
  return UNIT_SINGULAR_MAP[clean] ?? clean;
}

export function classifyAisle(
  itemName: string,
  cache?: Record<string, ShoppingAisle>
): ShoppingAisle {
  const key = normalizeItemKey(itemName);
  if (cache && cache[key]) {
    return cache[key];
  }

  for (const rule of AISLE_KEYWORDS) {
    if (rule.pattern.test(key)) {
      return rule.aisle;
    }
  }

  return 'Övrigt';
}

export function mergeUnitAmounts(
  q1: number | null,
  u1: string | null,
  q2: number | null,
  u2: string | null
): { merged: true; quantity: number | null; unit: string | null } | { merged: false } {
  if (q1 === null && q2 === null) {
    return { merged: true, quantity: null, unit: u1 ?? u2 ?? null };
  }

  if (q1 === null || q2 === null) {
    return { merged: false };
  }

  const norm1 = normalizeUnitForMerge(u1);
  const norm2 = normalizeUnitForMerge(u2);

  if (norm1 === norm2) {
    const sum = q1 + q2;
    const preferredUnit =
      sum > 1 && u1 && u2
        ? u1.length >= u2.length
          ? u1
          : u2
        : u1 ?? u2 ?? null;
    return { merged: true, quantity: sum, unit: preferredUnit };
  }

  if (norm1 in METRIC_VOLUME_ML && norm2 in METRIC_VOLUME_ML) {
    const totalMl = q1 * METRIC_VOLUME_ML[norm1] + q2 * METRIC_VOLUME_ML[norm2];
    const converted = convertAmount(totalMl, 'ml', 'metric');
    return {
      merged: true,
      quantity: Math.round(converted.quantity * 100) / 100,
      unit: converted.unit,
    };
  }

  if (norm1 in METRIC_WEIGHT_G && norm2 in METRIC_WEIGHT_G) {
    const totalG = q1 * METRIC_WEIGHT_G[norm1] + q2 * METRIC_WEIGHT_G[norm2];
    const converted = convertAmount(totalG, 'g', 'metric');
    return {
      merged: true,
      quantity: Math.round(converted.quantity * 100) / 100,
      unit: converted.unit,
    };
  }

  return { merged: false };
}

export interface PlannedShoppingUpdate {
  id: string;
  quantity: number | null;
  unit: string | null;
}

export interface PlannedShoppingInsert {
  item: string;
  quantity: number | null;
  unit: string | null;
  aisle: ShoppingAisle;
  recipe_id: string | null;
  recipe_title: string | null;
}

export interface ShoppingMergePlan {
  toUpdate: PlannedShoppingUpdate[];
  toInsert: PlannedShoppingInsert[];
}

export function planShoppingMerge(
  existingItems: ShoppingItem[],
  incomingItems: NewShoppingItemInput[],
  aisleCache?: Record<string, ShoppingAisle>
): ShoppingMergePlan {
  const workingExisting = existingItems
    .filter((it) => !it.checked)
    .map((it) => ({
      id: it.id,
      key: normalizeItemKey(it.item),
      quantity: it.quantity,
      unit: it.unit,
      changed: false,
    }));

  const toInsert: PlannedShoppingInsert[] = [];

  for (const rawIn of incomingItems) {
    const cleanItem = rawIn.item.trim();
    if (!cleanItem) continue;
    const key = normalizeItemKey(cleanItem);
    const aisle = rawIn.aisle ?? classifyAisle(cleanItem, aisleCache);

    let mergedIntoExisting = false;
    for (const ex of workingExisting) {
      if (ex.key !== key) continue;
      const merged = mergeUnitAmounts(ex.quantity, ex.unit, rawIn.quantity, rawIn.unit);
      if (merged.merged) {
        ex.quantity = merged.quantity;
        ex.unit = merged.unit;
        ex.changed = true;
        mergedIntoExisting = true;
        break;
      }
    }
    if (mergedIntoExisting) continue;

    let mergedIntoPending = false;
    for (const pend of toInsert) {
      if (normalizeItemKey(pend.item) !== key) continue;
      const merged = mergeUnitAmounts(pend.quantity, pend.unit, rawIn.quantity, rawIn.unit);
      if (merged.merged) {
        pend.quantity = merged.quantity;
        pend.unit = merged.unit;
        mergedIntoPending = true;
        break;
      }
    }
    if (mergedIntoPending) continue;

    toInsert.push({
      item: cleanItem,
      quantity: rawIn.quantity,
      unit: rawIn.unit,
      aisle,
      recipe_id: rawIn.recipe_id ?? null,
      recipe_title: rawIn.recipe_title ?? null,
    });
  }

  const toUpdate: PlannedShoppingUpdate[] = workingExisting
    .filter((ex) => ex.changed)
    .map((ex) => ({
      id: ex.id,
      quantity: ex.quantity,
      unit: ex.unit,
    }));

  return { toUpdate, toInsert };
}

export function formatShoppingItemAmount(
  quantity: number | null,
  unit: string | null
): string {
  if (quantity === null) return '';
  const qtyText = formatQuantity(quantity);
  return unit ? `${qtyText} ${unit}` : qtyText;
}

export function formatShoppingItemLine(
  item: Pick<ShoppingItem, 'quantity' | 'unit' | 'item'>
): string {
  const amt = formatShoppingItemAmount(item.quantity, item.unit);
  return amt ? `${amt} ${item.item}` : item.item;
}

export function formatOurGroceriesText(items: ShoppingItem[]): string {
  const unchecked = items.filter((it) => !it.checked);
  const lines: string[] = [];

  for (const aisle of SHOPPING_AISLES) {
    for (const item of unchecked) {
      if (item.aisle === aisle) {
        lines.push(formatShoppingItemLine(item));
      }
    }
  }

  return lines.join('\n');
}
