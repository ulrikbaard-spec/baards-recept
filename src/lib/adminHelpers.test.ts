import { describe, expect, it } from 'vitest';
import {
  filterAdminHouseholds,
  filterAdminUsers,
  formatAdminDateSv,
  getAiQuotaPercent,
  isUserBanned,
} from '@/lib/adminHelpers';
import type { AdminHouseholdSummary, AdminUserSummary } from '@/types/admin';

const sampleUsers: AdminUserSummary[] = [
  {
    id: '1',
    email: 'ulrik@baard.se',
    displayName: 'Ulrik',
    isSuperAdmin: true,
    mustChangePassword: false,
    activeHouseholdId: 'h1',
    createdAt: '2026-01-01T00:00:00Z',
    lastSignInAt: '2026-12-20T12:00:00Z',
    bannedUntil: null,
    households: [
      { householdId: 'h1', householdName: 'Familjen Baard', role: 'owner' },
    ],
  },
  {
    id: '2',
    email: 'anna@example.se',
    displayName: 'Anna Svensson',
    isSuperAdmin: false,
    mustChangePassword: true,
    activeHouseholdId: 'h2',
    createdAt: '2026-02-01T00:00:00Z',
    lastSignInAt: null,
    bannedUntil: '2099-01-01T00:00:00Z',
    households: [
      { householdId: 'h2', householdName: 'Sommarstugan', role: 'member' },
    ],
  },
];

const sampleHouseholds: AdminHouseholdSummary[] = [
  {
    id: 'h1',
    name: 'Familjen Baard',
    createdAt: '2026-01-01T00:00:00Z',
    memberCount: 4,
    recipeCount: 28,
    aiCallsThisMonth: 12,
    aiCostSekThisMonth: 0.45,
    aiMonthlyLimit: 200,
    ourgroceriesEnabled: true,
    ownerEmails: ['ulrik@baard.se'],
    activeInvitations: [],
  },
  {
    id: 'h2',
    name: 'Sommarstugan',
    createdAt: '2026-02-01T00:00:00Z',
    memberCount: 2,
    recipeCount: 5,
    aiCallsThisMonth: 45,
    aiCostSekThisMonth: 1.2,
    aiMonthlyLimit: 50,
    ourgroceriesEnabled: false,
    ownerEmails: ['anna@example.se'],
    activeInvitations: [],
  },
];

describe('adminHelpers', () => {
  it('detects banned users accurately', () => {
    const now = Date.parse('2026-12-26T12:00:00Z');
    expect(isUserBanned(null, now)).toBe(false);
    expect(isUserBanned('2026-12-25T12:00:00Z', now)).toBe(false);
    expect(isUserBanned('2099-01-01T00:00:00Z', now)).toBe(true);
    expect(isUserBanned('invalid', now)).toBe(false);
  });

  it('filters users by email, name, and household name', () => {
    expect(filterAdminUsers(sampleUsers, '')).toHaveLength(2);
    expect(filterAdminUsers(sampleUsers, 'anna@')).toHaveLength(1);
    expect(filterAdminUsers(sampleUsers, 'svensson')[0].id).toBe('2');
    expect(filterAdminUsers(sampleUsers, 'baard')[0].id).toBe('1');
  });

  it('filters households by name and owner email', () => {
    expect(filterAdminHouseholds(sampleHouseholds, 'stugan')[0].id).toBe('h2');
    expect(filterAdminHouseholds(sampleHouseholds, 'ulrik@')[0].id).toBe('h1');
  });

  it('formats dates and clamps AI quota percentage', () => {
    expect(formatAdminDateSv(null)).toBe('Aldrig');
    expect(formatAdminDateSv('not-a-date')).toBe('Okänt');
    expect(formatAdminDateSv('2026-12-20T12:00:00Z')).toContain('2026');

    expect(getAiQuotaPercent(25, 100)).toBe(25);
    expect(getAiQuotaPercent(150, 100)).toBe(100);
    expect(getAiQuotaPercent(10, 0)).toBe(0);
    expect(getAiQuotaPercent(10, null)).toBe(0);
  });
});
