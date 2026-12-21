export const PANTRY_STORAGE_KEY = 'baards_pantry_staples_v1';

export const DEFAULT_PANTRY_STAPLES: readonly string[] = [
  'salt',
  'svartpeppar',
  'vitpeppar',
  'peppar',
  'vatten',
  'olivolja',
  'rapsolja',
  'olja',
  'smör',
  'vetemjöl',
  'strösocker',
  'socker',
];

function normalizeStaple(name: string): string {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function readPantryStaples(): string[] {
  try {
    const raw = window.localStorage.getItem(PANTRY_STORAGE_KEY);
    if (!raw) return [...DEFAULT_PANTRY_STAPLES];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...DEFAULT_PANTRY_STAPLES];
    const cleaned = parsed
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim().toLowerCase());
    return [...new Set(cleaned)];
  } catch {
    return [...DEFAULT_PANTRY_STAPLES];
  }
}

export function savePantryStaples(staples: string[]): string[] {
  const cleaned = [
    ...new Set(
      staples
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0)
    ),
  ];
  try {
    window.localStorage.setItem(PANTRY_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignorera lagringsfel
  }
  return cleaned;
}

export function isPantryStaple(
  itemName: string,
  staples: readonly string[] = DEFAULT_PANTRY_STAPLES
): boolean {
  const normalized = normalizeStaple(itemName);
  if (!normalized) return false;

  const stapleSet = new Set(staples.map(normalizeStaple).filter(Boolean));
  if (stapleSet.has(normalized)) return true;

  // Hantera kombinerade basvaror som "Salt och svartpeppar" eller "Smör eller olja"
  const parts = normalized
    .split(/\s+(?:och|eller|&|\/)\s+/)
    .map((part) => part.replace(/\s+efter\s+smak$/i, '').trim())
    .filter(Boolean);

  if (parts.length > 1) {
    return parts.every((part) => stapleSet.has(part));
  }

  const withoutEfterSmak = normalized.replace(/\s+efter\s+smak$/i, '').trim();
  return stapleSet.has(withoutEfterSmak);
}
