import { DEFAULT_PANTRY_STAPLES } from '@/lib/pantry';
import type {
  HouseholdInvitation,
  HouseholdSettings,
} from '@/types/household';

export const DEFAULT_HOUSEHOLD_ID = '00000000-0000-4000-8000-000000000001';

export const DEFAULT_NEW_HOUSEHOLD_AISLES: readonly string[] = [
  'Frukt & grönt',
  'Kött & fisk',
  'Mejeri & ägg',
  'Bröd & bageri',
  'Skafferi',
  'Kryddor & såser',
  'Fryst',
  'Dryck',
  'Övrigt',
];

function dedupeStrings(values: unknown[], lowercase = false): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(lowercase ? key : trimmed);
  }
  return out;
}

export function normalizeHouseholdSettings(raw: unknown): HouseholdSettings {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const aisles = Array.isArray(obj.shopping_aisles)
    ? dedupeStrings(obj.shopping_aisles, false)
    : [];

  const staples = Array.isArray(obj.pantry_staples)
    ? dedupeStrings(obj.pantry_staples, true)
    : [];

  const defaultList =
    typeof obj.ourgroceries_default_list === 'string' &&
    obj.ourgroceries_default_list.trim()
      ? obj.ourgroceries_default_list.trim()
      : undefined;

  const aiMonthlyLimit =
    typeof obj.ai_monthly_limit === 'number' &&
    Number.isFinite(obj.ai_monthly_limit) &&
    obj.ai_monthly_limit > 0
      ? Math.round(obj.ai_monthly_limit)
      : undefined;

  return {
    shopping_aisles:
      aisles.length > 0 ? aisles : [...DEFAULT_NEW_HOUSEHOLD_AISLES],
    pantry_staples:
      Array.isArray(obj.pantry_staples) ? staples : [...DEFAULT_PANTRY_STAPLES],
    ourgroceries_enabled: Boolean(obj.ourgroceries_enabled),
    ...(defaultList ? { ourgroceries_default_list: defaultList } : {}),
    ...(aiMonthlyLimit !== undefined ? { ai_monthly_limit: aiMonthlyLimit } : {}),
  };
}

export function buildInviteUrl(
  token: string,
  origin?: string,
  baseUrl?: string
): string {
  const resolvedOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const rawBase =
    baseUrl ??
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/');
  const trimmedOrigin = resolvedOrigin.replace(/\/+$/, '');
  const normalizedBase =
    rawBase === '/' || rawBase === ''
      ? '/'
      : `/${rawBase.replace(/^\/+/, '').replace(/\/+$/, '')}/`;
  const cleanToken = encodeURIComponent(token.trim());
  return `${trimmedOrigin}${normalizedBase}bjud-in/${cleanToken}`;
}

export function buildSharedRecipeUrl(
  token: string,
  origin?: string,
  baseUrl?: string
): string {
  const resolvedOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const rawBase =
    baseUrl ??
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/');
  const trimmedOrigin = resolvedOrigin.replace(/\/+$/, '');
  const normalizedBase =
    rawBase === '/' || rawBase === ''
      ? '/'
      : `/${rawBase.replace(/^\/+/, '').replace(/\/+$/, '')}/`;
  const cleanToken = encodeURIComponent(token.trim());
  return `${trimmedOrigin}${normalizedBase}delat/${cleanToken}`;
}

export function isInvitationActive(
  inv: Pick<HouseholdInvitation, 'accepted_at' | 'expires_at'>,
  nowMs: number = Date.now()
): boolean {
  if (inv.accepted_at) return false;
  const expiresMs = new Date(inv.expires_at).getTime();
  if (!Number.isFinite(expiresMs)) return false;
  return expiresMs > nowMs;
}
