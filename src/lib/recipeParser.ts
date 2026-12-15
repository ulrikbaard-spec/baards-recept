import type { RecipeCategory } from '@/config/family';
import { parseQuantityInput } from '@/lib/scaling';
import type { Recipe, RecipeDraft } from '@/types/recipe';

const KNOWN_UNITS = new Set([
  'dl',
  'msk',
  'tsk',
  'krm',
  'ml',
  'cl',
  'l',
  'g',
  'gram',
  'hg',
  'kg',
  'st',
  'styck',
  'stycken',
  'klyfta',
  'klyftor',
  'knippe',
  'knippen',
  'burk',
  'burkar',
  'förp',
  'paket',
  'pkt',
  'skiva',
  'skivor',
  'nypa',
  'nypor',
  'cup',
  'cups',
  'tbsp',
  'tsp',
  'oz',
  'lb',
  'lbs',
  'fl oz',
]);

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&aring;/g, 'å')
    .replace(/&auml;/g, 'ä')
    .replace(/&ouml;/g, 'ö')
    .replace(/&Aring;/g, 'Å')
    .replace(/&Auml;/g, 'Ä')
    .replace(/&Ouml;/g, 'Ö');
}

function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(
    input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  );
}

export function parseIsoDurationMinutes(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  const iso = trimmed.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/i);
  if (iso && (iso[1] || iso[2] || iso[3])) {
    const days = Number(iso[1] ?? 0);
    const hours = Number(iso[2] ?? 0);
    const mins = Number(iso[3] ?? 0);
    const total = days * 1440 + hours * 60 + mins;
    return total > 0 ? total : null;
  }

  const hoursAndMins = trimmed.match(/(\d+)\s*(?:tim|h)\D*(\d+)?\s*(?:min|m)?/i);
  if (hoursAndMins) {
    const h = Number(hoursAndMins[1]);
    const m = Number(hoursAndMins[2] ?? 0);
    return h * 60 + m;
  }

  const minMatch = trimmed.match(/(\d+)\s*(?:min|m)\b/i) ?? trimmed.match(/^(\d+)$/);
  if (minMatch) {
    const num = Number(minMatch[1]);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }

  return null;
}

export function mapCategoryToSwedish(
  raw: unknown,
  title = ''
): RecipeCategory {
  const combined = `${String(raw ?? '')} ${title}`.toLowerCase();
  if (/förrätt|starter|appetizer|snitt|skagen/.test(combined)) return 'Förrätt';
  if (/efterrätt|dessert|glass|paj|pudding|tiramisu/.test(combined)) return 'Efterrätt';
  if (/frukost|breakfast|gröt|pannkak|våffl|smoothiebowl/.test(combined)) return 'Frukost';
  if (/bak|kaka|tårta|bulle|bröd|kladdkaka|sockerkaka|cake|pastry|bread/.test(combined)) {
    return 'Bakning';
  }
  if (/dryck|drink|smoothie|lemonad|glögg|juice/.test(combined)) return 'Dryck';
  if (/snack|tilltugg|mellanmål|dip/.test(combined)) return 'Snacks';
  if (/tillbehör|side|sallad|dressing|röra/.test(combined)) return 'Tillbehör';
  return 'Huvudrätt';
}

export interface ParsedIngredientLine {
  group_name: string | null;
  quantity: number | null;
  quantity_max: number | null;
  unit: string | null;
  item: string;
  note: string | null;
  original_text: string;
}

function splitItemAndNote(rawItem: string): { item: string; note: string | null } {
  const trimmed = rawItem.trim();

  const commaIdx = trimmed.indexOf(',');
  if (commaIdx > 0) {
    const item = trimmed.slice(0, commaIdx).trim();
    const note = trimmed.slice(commaIdx + 1).trim();
    if (item && note) return { item, note };
  }

  const parenMatch = trimmed.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const item = parenMatch[1].trim();
    const note = parenMatch[2].trim();
    if (item && note) return { item, note };
  }

  return { item: trimmed, note: null };
}

export function parseIngredientLine(
  rawLine: string,
  groupName: string | null = null
): ParsedIngredientLine {
  const cleaned = rawLine
    .replace(/^[\s•*\-–—]+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return {
      group_name: groupName,
      quantity: null,
      quantity_max: null,
      unit: null,
      item: '',
      note: null,
      original_text: rawLine,
    };
  }

  // Matcha inledande antal eller intervall (t.ex. "2,5", "1 ½", "1/2", "2–3", "2-3")
  const qtyRegex =
    /^(\d+(?:[.,]\d+)?(?:\s*[¼½¾⅓⅔]|\s+\d+\/\d+|\/\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?(?:\s*[¼½¾⅓⅔]|\s+\d+\/\d+|\/\d+)?)?|[¼½¾⅓⅔](?:\s*[–-]\s*[¼½¾⅓⅔])?)\s+(.*)$/;
  const qtyMatch = cleaned.match(qtyRegex);

  if (!qtyMatch) {
    const { item, note } = splitItemAndNote(cleaned);
    return {
      group_name: groupName,
      quantity: null,
      quantity_max: null,
      unit: null,
      item,
      note,
      original_text: cleaned,
    };
  }

  const parsedQty = parseQuantityInput(qtyMatch[1]);
  if (parsedQty.quantity === null) {
    const { item, note } = splitItemAndNote(cleaned);
    return {
      group_name: groupName,
      quantity: null,
      quantity_max: null,
      unit: null,
      item,
      note,
      original_text: cleaned,
    };
  }

  const rest = qtyMatch[2].trim();
  const restTokens = rest.split(/\s+/);
  const firstTwo =
    restTokens.length >= 2
      ? `${restTokens[0]} ${restTokens[1]}`.toLowerCase().replace(/[.,]$/, '')
      : '';
  const firstOne = (restTokens[0] ?? '').toLowerCase().replace(/[.,]$/, '');

  let unit: string | null = null;
  let remainingItem = rest;

  if (firstTwo === 'fl oz' && restTokens.length >= 3) {
    unit = 'fl oz';
    remainingItem = restTokens.slice(2).join(' ');
  } else if (KNOWN_UNITS.has(firstOne) && restTokens.length >= 2) {
    unit = firstOne === 'gram' ? 'g' : firstOne;
    remainingItem = restTokens.slice(1).join(' ');
  }

  const { item, note } = splitItemAndNote(remainingItem);

  return {
    group_name: groupName,
    quantity: parsedQty.quantity,
    quantity_max: parsedQty.quantity_max,
    unit,
    item: item || remainingItem,
    note,
    original_text: cleaned,
  };
}

function findRecipeNode(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null;

  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findRecipeNode(item);
      if (hit) return hit;
    }
    return null;
  }

  const obj = node as Record<string, unknown>;
  const rawType = obj['@type'] ?? obj.type;
  const types = Array.isArray(rawType) ? rawType : [rawType];
  if (types.some((t) => typeof t === 'string' && /(^|:)Recipe$/i.test(t.trim()))) {
    return obj;
  }

  if (obj['@graph']) {
    return findRecipeNode(obj['@graph']);
  }

  return null;
}

function extractImageUrl(image: unknown): string | null {
  if (typeof image === 'string') return image.trim() || null;
  if (Array.isArray(image)) {
    for (const entry of image) {
      const url = extractImageUrl(entry);
      if (url) return url;
    }
    return null;
  }
  if (image && typeof image === 'object') {
    const url = (image as Record<string, unknown>).url;
    if (typeof url === 'string') return url.trim() || null;
  }
  return null;
}

function extractSourceName(recipe: Record<string, unknown>, sourceUrl?: string): string | null {
  const pub = recipe.publisher as Record<string, unknown> | undefined;
  if (pub && typeof pub.name === 'string' && pub.name.trim()) {
    return stripHtmlTags(pub.name);
  }
  const author = Array.isArray(recipe.author) ? recipe.author[0] : recipe.author;
  if (author && typeof author === 'object' && typeof (author as Record<string, unknown>).name === 'string') {
    return stripHtmlTags((author as Record<string, unknown>).name as string);
  }
  if (sourceUrl) {
    try {
      const host = new URL(sourceUrl).hostname.replace(/^www\./, '');
      if (host === 'ica.se') return 'ICA';
      if (host === 'arla.se') return 'Arla';
      if (host === 'koket.se') return 'Köket.se';
      if (host === 'coop.se') return 'Coop';
      return host;
    } catch {
      return null;
    }
  }
  return null;
}

function extractInstructions(instructions: unknown): string[] {
  const out: string[] = [];

  const walk = (item: unknown) => {
    if (!item) return;
    if (typeof item === 'string') {
      const lines = item
        .split(/\r?\n+/)
        .map((line) => stripHtmlTags(line).replace(/^\d+[.)]\s*/, '').trim())
        .filter(Boolean);
      out.push(...lines);
      return;
    }
    if (Array.isArray(item)) {
      item.forEach(walk);
      return;
    }
    if (typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      if (obj.itemListElement) {
        walk(obj.itemListElement);
        return;
      }
      const text = obj.text ?? obj.name;
      if (typeof text === 'string') {
        const clean = stripHtmlTags(text).replace(/^\d+[.)]\s*/, '').trim();
        if (clean) out.push(clean);
      }
    }
  };

  walk(instructions);
  return out;
}

export function parseJsonLdRecipe(
  htmlOrJson: string,
  sourceUrl?: string
): RecipeDraft | null {
  const candidates: string[] = [];
  const scriptRegex =
    /<script[^>]+type=["']application\/(?:ld(?:\+|&#x2b;|&#43;))?json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(htmlOrJson)) !== null) {
    candidates.push(match[1].trim());
  }
  if (candidates.length === 0 && htmlOrJson.trim().startsWith('{')) {
    candidates.push(htmlOrJson.trim());
  }

  for (const rawJson of candidates) {
    try {
      const parsed = JSON.parse(rawJson);
      const recipe = findRecipeNode(parsed);
      if (!recipe) continue;

      const title = stripHtmlTags(String(recipe.name ?? '')).trim();
      const rawIngredients = Array.isArray(recipe.recipeIngredient)
        ? recipe.recipeIngredient.map((l) => stripHtmlTags(String(l))).filter(Boolean)
        : [];
      const stepTexts = extractInstructions(recipe.recipeInstructions);

      if (!title || (rawIngredients.length === 0 && stepTexts.length === 0)) {
        continue;
      }

      const yieldMatch = String(recipe.recipeYield ?? '').match(/\d+/);
      const servings = yieldMatch
        ? Math.min(12, Math.max(1, Number(yieldMatch[0])))
        : 4;

      const prepMinutes = parseIsoDurationMinutes(recipe.prepTime);
      const cookMinutes =
        parseIsoDurationMinutes(recipe.cookTime) ??
        (prepMinutes === null ? parseIsoDurationMinutes(recipe.totalTime) : null);

      const rawKeywords = Array.isArray(recipe.keywords)
        ? recipe.keywords.map((k) => stripHtmlTags(String(k)))
        : typeof recipe.keywords === 'string'
          ? recipe.keywords.split(',').map((k) => stripHtmlTags(k))
          : [];

      const tags = rawKeywords.filter((t) => t.length > 0 && t.length <= 28).slice(0, 5);

      return {
        title,
        category: mapCategoryToSwedish(recipe.recipeCategory, title),
        tags,
        servings,
        prep_minutes: prepMinutes,
        cook_minutes: cookMinutes,
        source_name: extractSourceName(recipe, sourceUrl),
        source_url: sourceUrl ?? null,
        image_url: extractImageUrl(recipe.image),
        image_path: null,
        notes: null,
        ingredients: rawIngredients.map((line, idx) => ({
          ...parseIngredientLine(line),
          sort_order: idx,
        })),
        steps: stepTexts.map((instruction, idx) => ({
          step_number: idx + 1,
          instruction,
          duration_minutes: null,
        })),
      };
    } catch {
      // Hoppa över ogiltiga JSON-block
    }
  }

  return null;
}

export function parseRawRecipeText(
  rawText: string,
  sourceName = 'Inklistrad text'
): RecipeDraft {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title = 'Importerat recept';
  let startIdx = 0;

  const isHeaderLine = (line: string) =>
    /^(ingredienser|ingredients|gör så här|instruktioner|tillagning|beredning|instructions|method)[:\s]*$/i.test(
      line
    );

  if (lines.length > 0 && !isHeaderLine(lines[0])) {
    title = lines[0].replace(/^#+\s*/, '').trim();
    startIdx = 1;
  }

  let servings = 4;
  let cookMinutes: number | null = null;
  let mode: 'meta' | 'ingredients' | 'steps' = 'ingredients';
  let currentGroup: string | null = null;

  const ingredients: RecipeDraft['ingredients'] = [];
  const steps: RecipeDraft['steps'] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];

    if (/^(ingredienser|ingredients)[:\s]*$/i.test(line)) {
      mode = 'ingredients';
      continue;
    }

    if (/^(gör så här|instruktioner|tillagning|beredning|instructions|method)[:\s]*$/i.test(line)) {
      mode = 'steps';
      continue;
    }

    const srvMatch = line.match(/^(\d{1,2})\s*(?:portioner|port|servings)\b/i);
    if (srvMatch && i <= 3) {
      servings = Math.min(12, Math.max(1, Number(srvMatch[1])));
      continue;
    }

    const timeMatch = line.match(/^(?:tid|tillagningstid)[:\s]+(.+)$/i);
    if (timeMatch && i <= 4) {
      cookMinutes = parseIsoDurationMinutes(timeMatch[1]);
      continue;
    }

    if (mode === 'ingredients') {
      // Rad som slutar med ":" tolkas som ingrediensgrupp (t.ex. "Sås:")
      if (line.endsWith(':') && line.length <= 40) {
        currentGroup = line.slice(0, -1).trim();
        continue;
      }

      // Om vi möter en tydligt numrerad instruktion eller en lång mening (> 75 tecken)
      if (/^\d+[.)]\s+/.test(line) || line.length > 85) {
        mode = 'steps';
      }
    }

    if (mode === 'ingredients') {
      const parsed = parseIngredientLine(line, currentGroup);
      if (parsed.item) {
        ingredients.push({ ...parsed, sort_order: ingredients.length });
      }
    } else {
      const instruction = line.replace(/^\d+[.)]\s*/, '').trim();
      if (instruction) {
        steps.push({
          step_number: steps.length + 1,
          instruction,
          duration_minutes: null,
        });
      }
    }
  }

  return {
    title,
    category: mapCategoryToSwedish('', title),
    tags: [],
    servings,
    prep_minutes: null,
    cook_minutes: cookMinutes,
    source_name: sourceName,
    source_url: null,
    image_url: null,
    image_path: null,
    notes: null,
    ingredients,
    steps,
  };
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findPossibleDuplicate(
  title: string,
  existingRecipes: Recipe[]
): Recipe | undefined {
  const norm = normalizeTitle(title);
  if (norm.length < 4) return undefined;

  return existingRecipes.find((recipe) => {
    const existingNorm = normalizeTitle(recipe.title);
    if (existingNorm === norm) return true;
    if (norm.length >= 6 && existingNorm.length >= 6) {
      return existingNorm.includes(norm) || norm.includes(existingNorm);
    }
    return false;
  });
}
