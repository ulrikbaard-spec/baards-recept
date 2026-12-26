import type { HouseholdRole } from '@/types/household';

export interface AdminUserMembership {
  householdId: string;
  householdName: string;
  role: HouseholdRole;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  displayName: string;
  isSuperAdmin: boolean;
  mustChangePassword: boolean;
  activeHouseholdId: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  bannedUntil: string | null;
  households: AdminUserMembership[];
}

export interface AdminActiveInvite {
  id: string;
  email: string | null;
  token: string;
  role: HouseholdRole;
  expiresAt: string;
  createdAt: string;
}

export interface AdminHouseholdSummary {
  id: string;
  name: string;
  createdAt: string;
  memberCount: number;
  recipeCount: number;
  aiCallsThisMonth: number;
  aiCostSekThisMonth: number;
  aiMonthlyLimit: number | null;
  ourgroceriesEnabled: boolean;
  ownerEmails: string[];
  activeInvitations: AdminActiveInvite[];
}

export interface AdminSummaryStats {
  totalUsers: number;
  totalHouseholds: number;
  totalRecipes: number;
  totalAiCallsThisMonth: number;
  totalAiCostSekThisMonth: number;
}

export interface AdminOverview {
  users: AdminUserSummary[];
  households: AdminHouseholdSummary[];
  summary: AdminSummaryStats;
}
