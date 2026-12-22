import type { RecipeCategory } from '@/config/family';
import { normalizeTags } from '@/lib/recipeTools';
import { parseQuantityInput } from '@/lib/scaling';
import type { Recipe, RecipeDraft } from '@/types/recipe';

const KNOWN_UNITS = new Set([
  'dl',
  'deciliter',
  'msk',
  'matsked',
  'matskedar',
  'tsk',
  'tesked',
  'teskedar',
  'krm',
  'kryddmått',
  'ml',
  'milliliter',
  'cl',
  'centiliter',
  'l',
  'liter',
  'g',
  'gram',
  'hg',
  'hekto',
  'hektogram',
  'kg',
  'kilogram',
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
  'förpackning',
  'förpackningar',
  'paket',
  'pkt',
  'skiva',
  'skivor',
  'nypa',
  'nypor',
  'kruka',
  'krukor',
  'näve',
  'nävar',
  'stjälk',
  'stjälkar',
  'kvist',
  'kvistar',
  'bit',
  'bitar',
  'ask',
  'askar',
  'påse',
  'påsar',
  'flaska',
  'flaskor',
  'tub',
  'tuber',
  'cup',
  'cups',
  'tbsp',
  'tsp',
  'oz',
  'lb',
  'lbs',
  'fl oz',
]);

const UNIT_NORMALIZATION_MAP: Record<string, string> = {
  förpackning: 'förp',
  förpackningar: 'förp',
  matsked: 'msk',
  matskedar: 'msk',
  tesked: 'tsk',
  teskedar: 'tsk',
  kryddmått: 'krm',
  deciliter: 'dl',
  centiliter: 'cl',
  milliliter: 'ml',
  liter: 'l',
  gram: 'g',
  kilogram: 'kg',
  hekto: 'hg',
  hektogram: 'hg',
  styck: 'st',
  stycken: 'st',
};

const SINGLE_WORD_UNITS_SORTED = [...KNOWN_UNITS]
  .filter((u) => !u.includes(' '))
  .sort((a, b) => b.length - a.length);

const GLUED_QTY_UNIT_REGEX = new RegExp(
  `^(\\d+(?:[.,]\\d+)?(?:\\s*[¼½¾⅓⅔]|\\s+\\d+\\/\\d+|\\/\\d+)?(?:\\s*[–-]\\s*\\d+(?:[.,]\\d+)?(?:\\s*[¼½¾⅓⅔]|\\s+\\d+\\/\\d+|\\/\\d+)?)?|[¼½¾⅓⅔](?:\\s*[–-]\\s*[¼½¾⅓⅔])?)(${SINGLE_WORD_UNITS_SORTED.join('|')})(?=\\s|$)(.*)$`,
  'i'
);

const QTY_PATTERN_SOURCE =
  '(\\d+(?:[.,]\\d+)?(?:\\s*[¼½¾⅓⅔]|\\s+\\d+\\/\\d+|\\/\\d+)?(?:\\s*[–-]\\s*\\d+(?:[.,]\\d+)?(?:\\s*[¼½¾⅓⅔]|\\s+\\d+\\/\\d+|\\/\\d+)?)?|[¼½¾⅓⅔](?:\\s*[–-]\\s*[¼½¾⅓⅔])?)';

const LEADING_APPROX_REGEX =
  /^(?:ca\.?|c:a|cirka|drygt|knappt|ungefär|about|approx\.?)\s+/i;

const SPACE_QTY_REGEX = new RegExp(`^${QTY_PATTERN_SOURCE}\\s+(.*)$`);
const STANDALONE_QTY_ONLY_REGEX = new RegExp(`^${QTY_PATTERN_SOURCE}$`);

const BOILERPLATE_LINE_REGEX =
  /^(?:hem|recept|antal portioner|skriv ut|spara recept|spara|dela|dela recept|tillagningstid)$/i;

const INGREDIENT_HEADER_REGEX = /^(ingredienser|ingredients)[:\s]*$/i;
const STEP_HEADER_REGEX =
  /^(gör så\s?här|så här gör du|instruktioner|tillagning|beredning|instructions|method)[:\s]*$/i;

function normalizeParsedUnit(rawUnit: string): string {
  const clean = rawUnit.toLowerCase().replace(/[.,]$/, '');
  return UNIT_NORMALIZATION_MAP[clean] ?? clean;
}

function stripLeadingApprox(input: string): string {
  return input.replace(LEADING_APPROX_REGEX, '').trim();
}

function isStandaloneQtyOrUnitLine(rawLine: string): boolean {
  const cleaned = stripLeadingApprox(
    rawLine
      .replace(/^[\s•*\-–—]+/, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
  if (!cleaned) return false;
  if (STANDALONE_QTY_ONLY_REGEX.test(cleaned)) return true;

  const gluedMatch = cleaned.match(GLUED_QTY_UNIT_REGEX);
  if (gluedMatch && !gluedMatch[3].trim()) {
    return true;
  }

  const spacedMatch = cleaned.match(SPACE_QTY_REGEX);
  if (spacedMatch) {
    const rest = spacedMatch[2].trim().toLowerCase().replace(/[.,]$/, '');
    if (KNOWN_UNITS.has(rest)) return true;
  }

  return false;
}

function lineStartsWithQuantityAndUnit(rawLine: string): boolean {
  const cleaned = stripLeadingApprox(
    rawLine
      .replace(/^[\s•*\-–—]+/, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
  if (!cleaned) return false;
  if (GLUED_QTY_UNIT_REGEX.test(cleaned)) return true;
  const spacedMatch = cleaned.match(SPACE_QTY_REGEX);
  if (!spacedMatch) return false;
  const firstWord = (spacedMatch[2].trim().split(/\s+/)[0] ?? '')
    .toLowerCase()
    .replace(/[.,]$/, '');
  return KNOWN_UNITS.has(firstWord);
}

function lineStartsWithQuantity(rawLine: string): boolean {
  const cleaned = stripLeadingApprox(
    rawLine
      .replace(/^[\s•*\-–—]+/, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
  if (!cleaned) return false;
  return (
    STANDALONE_QTY_ONLY_REGEX.test(cleaned) ||
    GLUED_QTY_UNIT_REGEX.test(cleaned) ||
    SPACE_QTY_REGEX.test(cleaned)
  );
}

function mergeSplitIngredientLines(lines: string[]): string[] {
  const merged: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1];
    if (
      next &&
      isStandaloneQtyOrUnitLine(current) &&
      !BOILERPLATE_LINE_REGEX.test(next) &&
      !INGREDIENT_HEADER_REGEX.test(next) &&
      !STEP_HEADER_REGEX.test(next) &&
      !(next.endsWith(':') && next.length <= 40) &&
      !/^\d+[.)]\s+/.test(next) &&
      !lineStartsWithQuantity(next)
    ) {
      merged.push(`${current} ${next}`);
      i += 1;
    } else {
      merged.push(current);
    }
  }
  return merged;
}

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
  if (/godis|julgodis|kola|knäck|fudge|tryffel|pralin|karamell|candy|toffee/.test(combined)) {
    return 'Godis';
  }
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

  const normalizedForMatch = stripLeadingApprox(cleaned);

  // Stöd både ihopskrivna mått ("2dl matlagningsgrädde", "500g kyckling") och vanliga ("2,5 dl mjöl")
  const gluedMatch = normalizedForMatch.match(GLUED_QTY_UNIT_REGEX);
  if (gluedMatch) {
    const parsedQty = parseQuantityInput(gluedMatch[1]);
    const remainingItem = gluedMatch[3].trim();
    if (parsedQty.quantity !== null && remainingItem) {
      const { item, note } = splitItemAndNote(remainingItem);
      return {
        group_name: groupName,
        quantity: parsedQty.quantity,
        quantity_max: parsedQty.quantity_max,
        unit: normalizeParsedUnit(gluedMatch[2]),
        item: item || remainingItem,
        note,
        original_text: cleaned,
      };
    }
  }

  const qtyMatch = normalizedForMatch.match(SPACE_QTY_REGEX);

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
    unit = normalizeParsedUnit(firstOne);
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
        ? Math.min(20, Math.max(1, Number(yieldMatch[0])))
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

      const tags = normalizeTags(rawKeywords)
        .filter((t) => t.length <= 28)
        .slice(0, 5);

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
    INGREDIENT_HEADER_REGEX.test(line) || STEP_HEADER_REGEX.test(line);

  const nonBoilerplate = lines.filter((line) => !BOILERPLATE_LINE_REGEX.test(line));

  if (nonBoilerplate.length > 0 && !isHeaderLine(nonBoilerplate[0])) {
    title = nonBoilerplate[0].replace(/^#+\s*/, '').trim();
    startIdx = 1;
  }

  const bodyLines = mergeSplitIngredientLines(nonBoilerplate.slice(startIdx));

  let servings = 4;
  let cookMinutes: number | null = null;
  let mode: 'meta' | 'ingredients' | 'steps' = 'ingredients';
  let currentGroup: string | null = null;

  const ingredients: RecipeDraft['ingredients'] = [];
  const steps: RecipeDraft['steps'] = [];

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i];

    if (INGREDIENT_HEADER_REGEX.test(line)) {
      mode = 'ingredients';
      continue;
    }

    if (STEP_HEADER_REGEX.test(line)) {
      mode = 'steps';
      continue;
    }

    const srvMatch = line.match(/^(\d{1,2})\s*(?:portioner|port|servings)\b/i);
    if (srvMatch && i <= 3) {
      servings = Math.min(20, Math.max(1, Number(srvMatch[1])));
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

      // Växla till steg vid tydligt numrerat steg eller lång mening som inte startar med mängd + enhet
      if (
        /^\d+[.)]\s+[A-ZÅÄÖ]/.test(line) ||
        (line.length > 110 && !lineStartsWithQuantityAndUnit(line))
      ) {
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
