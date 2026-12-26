import type { AdminHouseholdSummary, AdminUserSummary } from '@/types/admin';

export function isUserBanned(
  bannedUntil: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!bannedUntil) return false;
  const ts = new Date(bannedUntil).getTime();
  if (!Number.isFinite(ts)) return false;
  return ts > nowMs;
}

export function filterAdminUsers(
  users: readonly AdminUserSummary[],
  query: string
): AdminUserSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...users];
  return users.filter(
    (u) =>
      u.email.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q) ||
      u.households.some((h) => h.householdName.toLowerCase().includes(q))
  );
}

export function filterAdminHouseholds(
  households: readonly AdminHouseholdSummary[],
  query: string
): AdminHouseholdSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...households];
  return households.filter(
    (h) =>
      h.name.toLowerCase().includes(q) ||
      h.ownerEmails.some((e) => e.toLowerCase().includes(q))
  );
}

export function formatAdminDateSv(iso: string | null | undefined): string {
  if (!iso) return 'Aldrig';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return 'Okänt';
  return date.toLocaleDateString('sv-SE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getAiQuotaPercent(
  calls: number,
  limit: number | null | undefined
): number {
  if (!limit || limit <= 0) return 0;
  const pct = (calls / limit) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}
