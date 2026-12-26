import { supabase } from '@/services/supabase';
import type { AdminActiveInvite, AdminOverview } from '@/types/admin';
import type { HouseholdRole } from '@/types/household';

async function extractAdminError(error: unknown): Promise<string> {
  const ctx = (error as { context?: unknown })?.context;
  if (ctx instanceof Response) {
    try {
      const parsed = (await ctx.clone().json()) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      // Ignorera om svaret inte är JSON
    }
  }
  return error instanceof Error
    ? error.message
    : 'Kunde inte nå admin-funktionen.';
}

async function invokeAdmin<T>(payload: Record<string, unknown>): Promise<T> {
  if (!supabase) {
    throw new Error('Admin kräver anslutning till Supabase.');
  }

  const { data, error } = await supabase.functions.invoke<
    T & { error?: string }
  >('admin-manage', {
    body: payload,
  });

  if (error) {
    throw new Error(await extractAdminError(error));
  }

  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String(data.error));
  }

  if (!data) {
    throw new Error('Tomt svar från admin-funktionen.');
  }

  return data;
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  return invokeAdmin<AdminOverview>({ action: 'overview' });
}

export async function adminCreateUser(params: {
  email: string;
  displayName: string;
  password: string;
  mustChangePassword?: boolean;
  householdId?: string | null;
  role?: HouseholdRole;
}): Promise<{ ok: true; userId: string }> {
  return invokeAdmin({
    action: 'create_user',
    email: params.email,
    displayName: params.displayName,
    password: params.password,
    mustChangePassword: params.mustChangePassword ?? true,
    householdId: params.householdId ?? null,
    role: params.role ?? 'member',
  });
}

export async function adminSetUserPassword(params: {
  userId: string;
  password: string;
  mustChangePassword?: boolean;
}): Promise<{ ok: true }> {
  return invokeAdmin({
    action: 'set_user_password',
    userId: params.userId,
    password: params.password,
    mustChangePassword: Boolean(params.mustChangePassword),
  });
}

export async function adminToggleUserBan(
  userId: string,
  banned: boolean
): Promise<{ ok: true }> {
  return invokeAdmin({
    action: 'toggle_user_ban',
    userId,
    banned,
  });
}

export async function adminDeleteUser(userId: string): Promise<{ ok: true }> {
  return invokeAdmin({
    action: 'delete_user',
    userId,
  });
}

export async function adminCreateHousehold(params: {
  name: string;
  ownerUserId?: string;
  aiMonthlyLimit?: number;
  ourgroceriesEnabled?: boolean;
}): Promise<{ ok: true; household: { id: string; name: string } }> {
  return invokeAdmin({
    action: 'create_household',
    name: params.name,
    ownerUserId: params.ownerUserId,
    aiMonthlyLimit: params.aiMonthlyLimit,
    ourgroceriesEnabled: params.ourgroceriesEnabled,
  });
}

export async function adminUpdateHousehold(params: {
  householdId: string;
  name?: string;
  aiMonthlyLimit?: number;
  ourgroceriesEnabled?: boolean;
}): Promise<{ ok: true }> {
  return invokeAdmin({
    action: 'update_household',
    householdId: params.householdId,
    name: params.name,
    aiMonthlyLimit: params.aiMonthlyLimit,
    ourgroceriesEnabled: params.ourgroceriesEnabled,
  });
}

export async function adminDeleteHousehold(
  householdId: string
): Promise<{ ok: true }> {
  return invokeAdmin({
    action: 'delete_household',
    householdId,
  });
}

export async function adminAddMember(params: {
  householdId: string;
  userId: string;
  role: HouseholdRole;
}): Promise<{ ok: true }> {
  return invokeAdmin({
    action: 'add_member',
    householdId: params.householdId,
    userId: params.userId,
    role: params.role,
  });
}

export async function adminRemoveMember(params: {
  householdId: string;
  userId: string;
}): Promise<{ ok: true }> {
  return invokeAdmin({
    action: 'remove_member',
    householdId: params.householdId,
    userId: params.userId,
  });
}

export async function adminCreateInvite(params: {
  householdId: string;
  email?: string | null;
  role: HouseholdRole;
}): Promise<{ ok: true; invitation: AdminActiveInvite }> {
  return invokeAdmin({
    action: 'create_invite',
    householdId: params.householdId,
    email: params.email ?? null,
    role: params.role,
  });
}
