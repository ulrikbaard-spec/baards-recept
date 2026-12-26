const TRACKING_PARAM_PREFIXES = ['utm_'];
const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'ref',
  'mc_cid',
  'mc_eid',
  'igshid',
]);

export interface GlobalDedupCandidate {
  id: string;
  household_id: string;
  origin_recipe_id?: string | null;
  title: string;
  source_url?: string | null;
  has_image: boolean;
  ingredient_items: readonly string[];
  step_count: number;
  has_notes: boolean;
  created_at: string;
}

export interface DeduplicatedGroup<T extends GlobalDedupCandidate> {
  winner: T;
  in_my_cookbook: boolean;
  my_recipe_id: string | null;
  duplicate_count: number;
}

export function normalizeSourceUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (!candidate.includes('.') || /\s/.test(candidate)) {
      return null;
    }
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (!host) return null;

  const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();

  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    const lk = key.toLowerCase();
    if (TRACKING_PARAMS.has(lk)) return;
    if (TRACKING_PARAM_PREFIXES.some((prefix) => lk.startsWith(prefix))) return;
    keptParams.push([lk, value]);
  });
  keptParams.sort((a, b) =>
    a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])
  );

  const query =
    keptParams.length > 0
      ? `?${keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
      : '';

  return `${host}${pathname}${query}`;
}

export function normalizeRecipeTitle(title: string): string {
  return title
    .toLocaleLowerCase('sv-SE')
    .replace(/[()[\]{}"'“”‘’.,!?:;/\\–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractIngredientSet(items: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const raw of items) {
    const cleaned = raw
      .toLocaleLowerCase('sv-SE')
      .replace(/[()[\]{}"'.,!?:;]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) out.add(cleaned);
  }
  return out;
}

export function ingredientJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

interface PreparedCandidate<T extends GlobalDedupCandidate> {
  raw: T;
  rootId: string;
  normalizedSourceUrl: string | null;
  normalizedTitle: string;
  ingredientSet: Set<string>;
}

function prepareCandidate<T extends GlobalDedupCandidate>(
  raw: T
): PreparedCandidate<T> {
  return {
    raw,
    rootId: raw.origin_recipe_id || raw.id,
    normalizedSourceUrl: normalizeSourceUrl(raw.source_url),
    normalizedTitle: normalizeRecipeTitle(raw.title),
    ingredientSet: extractIngredientSet(raw.ingredient_items),
  };
}

export function arePreparedRecipesDuplicate<T extends GlobalDedupCandidate>(
  a: PreparedCandidate<T>,
  b: PreparedCandidate<T>
): boolean {
  // Regel A: härstamning (kopierat via global sök eller delningslänk)
  if (a.rootId === b.rootId) return true;

  // Regel B: samma normaliserade webbkälla
  if (
    a.normalizedSourceUrl &&
    b.normalizedSourceUrl &&
    a.normalizedSourceUrl === b.normalizedSourceUrl
  ) {
    return true;
  }

  // Regel C: exakt samma normaliserade titel + hög ingrediensöverlapp (>= 80 %)
  if (
    a.normalizedTitle &&
    a.normalizedTitle === b.normalizedTitle &&
    a.ingredientSet.size >= 2 &&
    b.ingredientSet.size >= 2 &&
    ingredientJaccard(a.ingredientSet, b.ingredientSet) >= 0.8
  ) {
    return true;
  }

  return false;
}

export function areRecipesDuplicate(
  a: GlobalDedupCandidate,
  b: GlobalDedupCandidate
): boolean {
  return arePreparedRecipesDuplicate(prepareCandidate(a), prepareCandidate(b));
}

function scoreCandidate(c: GlobalDedupCandidate): number {
  const imageScore = c.has_image ? 1000 : 0;
  const ingScore = Math.min(c.ingredient_items.length, 30) * 5;
  const stepScore = Math.min(c.step_count, 20) * 5;
  const notesScore = c.has_notes ? 10 : 0;
  return imageScore + ingScore + stepScore + notesScore;
}

function compareWinner<T extends GlobalDedupCandidate>(
  a: T,
  b: T,
  myHouseholdId: string | null
): number {
  const aMine = Boolean(myHouseholdId && a.household_id === myHouseholdId);
  const bMine = Boolean(myHouseholdId && b.household_id === myHouseholdId);
  if (aMine !== bMine) return aMine ? -1 : 1;

  const scoreDiff = scoreCandidate(b) - scoreCandidate(a);
  if (scoreDiff !== 0) return scoreDiff;

  const aTime = Date.parse(a.created_at) || Number.MAX_SAFE_INTEGER;
  const bTime = Date.parse(b.created_at) || Number.MAX_SAFE_INTEGER;
  return aTime - bTime;
}

export function deduplicateGlobalCandidates<T extends GlobalDedupCandidate>(
  globalCandidates: readonly T[],
  myHouseholdRecipes: readonly GlobalDedupCandidate[],
  myHouseholdId: string | null
): DeduplicatedGroup<T>[] {
  const n = globalCandidates.length;
  if (n === 0) return [];

  const preparedGlobal = globalCandidates.map(prepareCandidate);
  const preparedMine = myHouseholdRecipes.map(prepareCandidate);

  // Union-Find för att slå ihop dubblettkedjor (A -> B -> C)
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let cur = x;
    while (parent[cur] !== r) {
      const next = parent[cur];
      parent[cur] = r;
      cur = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (arePreparedRecipesDuplicate(preparedGlobal[i], preparedGlobal[j])) {
        union(i, j);
      }
    }
  }

  const groupMap = new Map<number, PreparedCandidate<T>[]>();
  for (let i = 0; i < n; i += 1) {
    const root = find(i);
    const list = groupMap.get(root) ?? [];
    list.push(preparedGlobal[i]);
    groupMap.set(root, list);
  }

  const results: DeduplicatedGroup<T>[] = [];
  for (const members of groupMap.values()) {
    const sorted = [...members]
      .map((m) => m.raw)
      .sort((a, b) => compareWinner(a, b, myHouseholdId));
    const winner = sorted[0];

    const householdIds = new Set(members.map((m) => m.raw.household_id));

    let myRecipeId: string | null =
      myHouseholdId && winner.household_id === myHouseholdId ? winner.id : null;

    if (!myRecipeId && preparedMine.length > 0) {
      for (const mine of preparedMine) {
        if (members.some((m) => arePreparedRecipesDuplicate(m, mine))) {
          myRecipeId = mine.raw.id;
          break;
        }
      }
    }

    if (myRecipeId && myHouseholdId) {
      householdIds.add(myHouseholdId);
    }

    results.push({
      winner,
      in_my_cookbook: Boolean(myRecipeId),
      my_recipe_id: myRecipeId,
      duplicate_count: householdIds.size,
    });
  }

  return results;
}
