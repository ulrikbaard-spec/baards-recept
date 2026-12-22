export const RETURN_TO_STORAGE_KEY = 'baards_return_to';

/**
 * Tillåter endast interna sökvägar som börjar med "/" (inte "//", inte backslashes
 * och inte /logga-in) så att omdirigering efter inloggning aldrig kan lämna appen.
 */
export function sanitizeReturnTo(raw: string | null | undefined): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return '/';
  if (trimmed.startsWith('//')) return '/';
  if (trimmed.includes('\\')) return '/';
  if (/^\/logga-in(?:[/?#]|$)/i.test(trimmed)) return '/';
  return trimmed;
}
