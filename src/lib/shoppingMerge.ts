import { formatQuantity } from '@/lib/scaling';
import { convertAmount } from '@/lib/units';
import {
  resolveAisleForHousehold,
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
    aisle: '6 Frusen Mat',
    pattern: swedishWordPattern(
      'fryst|frysta|frusen|frusna|glass|ärter|edamame|frysta bär|frusen spenat|pommes'
    ),
  },
  {
    aisle: '3 Hygien',
    pattern: swedishWordPattern(
      'soppåsar|soppåse|toapapper|toalettpapper|hushållspapper|diskmedel|tvål|schampo|balsam|tandkräm|tandborste|tvättmedel|sköljmedel|bakplåtspapper|plastfolie|aluminiumfolie|folie|fryspåsar|disktrasa|svamp'
    ),
  },
  {
    aisle: '10 Godis',
    pattern: swedishWordPattern(
      'godis|lösgodis|chips|ostbågar|popcorn|lakrits|halstabletter|halstablett|chokladkaka|smågodis|kex|kakor|marshmallows|tuggummi|nutella'
    ),
  },
  {
    aisle: '4 Dryck',
    pattern: swedishWordPattern(
      'juice|äppeljuice|apelsinjuice|läsk|cola|fanta|saft|vin|rödvin|vitt vin|öl|whiskey|whisky|cider|mineralvatten|bubbelvatten|energidryck|kaffe|te|chai|must|glögg'
    ),
  },
  {
    aisle: '11 Bröd',
    pattern: swedishWordPattern(
      'bröd|formbröd|toast|baguette|tortilla|pitabröd|korvbröd|hamburgerbröd|brioche|croissant|fralla|knäckebröd|tunnbröd|naan|surdegsbröd|ciabatta|pizzadeg'
    ),
  },
  {
    aisle: '2 Kött o Pålägg',
    pattern: swedishWordPattern(
      'kyckling|kycklingfilé|kycklingbröstfilé|kycklinglårfilé|köttfärs|nötfärs|blandfärs|fläsk|fläskfilé|fläskkött|bacon|skinka|pålägg|salami|leverpastej|korv|falukorv|biff|entrecote|oxfilé|lax|laxfilé|torsk|räkor|handskalade räkor|löjrom|tonfisk|sill|kalkon|lamm|pizza färsk'
    ),
  },
  {
    aisle: '9 Mejeri',
    pattern: swedishWordPattern(
      'mjölk|grädde|vispgrädde|mellangrädde|matlagningsgrädde|smör|margarin|ost|parmesan|mozzarella|feta|fetaost|halloumi|cheddar|färskost|philadelphia|crème fraîche|creme fraiche|gräddfil|yoghurt|grekisk yoghurt|turkisk yoghurt|kvarg|fil|ägg|majonnäs|aioli|havremjölk|havregrädde'
    ),
  },
  {
    aisle: '7 Frukt o Grönsaker',
    pattern: swedishWordPattern(
      'lök|rödlök|gul lök|purjolök|salladslök|vitlök|sötpotatis|potatis|morot|morötter|tomat|tomater|körsbärstomat|gurka|paprika|broccoli|spenat|bladspenat|rucola|sallad|avokado|citron|citronsaft|lime|apelsin|äpple|päron|banan|bär|blåbär|hallon|lingon|persilja|dill|färsk dill|koriander|basilika|ingefära|champinjon|champinjoner|svamp|squash|zucchini|aubergine|selleri|kål|majs|tomatsalsa'
    ),
  },
  {
    aisle: '5 Kryddor',
    pattern: swedishWordPattern(
      'salt|peppar|svartpeppar|vitpeppar|kanel|kardemumma|oregano|timjan|rosmarin|paprikapulver|paprikakrydda|curry|spiskummin|gurkmeja|chili|chiliflakes|vaniljsocker|bakpulver|bikarbonat|buljong|fond|kycklingfond|grönsaksbuljong|pepparrot|krydda|kryddor|oliver|kapris|soja|ostronsås|vinäger|senap|ketchup|sås'
    ),
  },
  {
    aisle: '8 Torrvaror',
    pattern: swedishWordPattern(
      'pasta|spaghetti|spagetti|tagliatelle|rigatoni|penne|makaroner|nudlar|risnudlar|ris|quinoa|couscous|mjöl|vetemjöl|grahamsmjöl|majsstärkelse|maizena|havregryn|socker|strösocker|florsocker|sirap|honung|kakao|choklad|olja|olivolja|rapsolja|tahini|soltorkade tomater|krossade tomater|kokosmjölk|bönor|linser|kikärtor|nötter|mandel|sesam|sesamfrön|ströbröd|pepparkakor|vatten'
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
  cache?: Record<string, ShoppingAisle>,
  householdAisles?: readonly string[]
): ShoppingAisle {
  const key = normalizeItemKey(itemName);
  if (cache && cache[key]) {
    if (!householdAisles || householdAisles.length === 0) {
      return cache[key];
    }
    return resolveAisleForHousehold(cache[key], householdAisles);
  }

  let matched: ShoppingAisle = '1 Diverse';
  for (const rule of AISLE_KEYWORDS) {
    if (rule.pattern.test(key)) {
      matched = rule.aisle;
      break;
    }
  }

  return householdAisles && householdAisles.length > 0
    ? resolveAisleForHousehold(matched, householdAisles)
    : matched;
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
  aisleCache?: Record<string, ShoppingAisle>,
  householdAisles?: readonly string[]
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
    const aisle = rawIn.aisle ?? classifyAisle(cleanItem, aisleCache, householdAisles);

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

export function formatOurGroceriesText(
  items: ShoppingItem[],
  aisles?: readonly string[]
): string {
  const unchecked = items.filter((it) => !it.checked);
  const orderedAisles = aisles && aisles.length > 0 ? aisles : SHOPPING_AISLES;
  const known = new Set(orderedAisles);
  const lines: string[] = [];

  for (const aisle of orderedAisles) {
    for (const item of unchecked) {
      if (item.aisle === aisle) {
        lines.push(formatShoppingItemLine(item));
      }
    }
  }

  for (const item of unchecked) {
    if (!known.has(item.aisle)) {
      lines.push(formatShoppingItemLine(item));
    }
  }

  return lines.join('\n');
}
