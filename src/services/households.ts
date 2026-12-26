import {
  ALLOWED_MEMBERS,
  FAMILY_NAME,
  normalizeEmail,
  pickAvatarColor,
} from '@/config/family';
import {
  DEFAULT_HOUSEHOLD_ID,
  normalizeHouseholdSettings,
} from '@/lib/householdSettings';
import { readPantryStaples } from '@/lib/pantry';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type {
  Household,
  HouseholdInvitation,
  HouseholdMember,
  HouseholdRole,
  HouseholdSettings,
} from '@/types/household';
import { SHOPPING_AISLES } from '@/types/shopping';

interface RawHouseholdRow {
  id: string;
  name: string;
  created_by: string | null;
  settings: unknown;
  created_at: string;
  updated_at: string;
}

interface RawMembershipRow {
  household_id: string;
  user_id: string;
  role: string;
  display_name: string;
  avatar_bg: string;
  joined_at: string;
}

interface RawProfileRow {
  user_id: string;
  email: string;
  display_name: string | null;
}

interface RawInvitationRow {
  id: string;
  household_id: string;
  email: string | null;
  token: string;
  role: string;
  invited_by: string | null;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  created_at: string;
}

const LOCAL_HOUSEHOLDS_KEY = 'baards_local_households_v1';

function makeLocalHousehold(): Household {
  const now = new Date().toISOString();
  return {
    id: DEFAULT_HOUSEHOLD_ID,
    name: FAMILY_NAME,
    created_by: `local-${ALLOWED_MEMBERS[0].email}`,
    role: 'owner',
    settings: {
      shopping_aisles: [...SHOPPING_AISLES],
      pantry_staples: readPantryStaples(),
      ourgroceries_enabled: true,
      ourgroceries_default_list: 'Handla',
      ai_monthly_limit: 200,
    },
    created_at: now,
    updated_at: now,
  };
}

function readLocalHouseholds(): Household[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_HOUSEHOLDS_KEY);
    if (!raw) return [makeLocalHousehold()];
    const parsed = JSON.parse(raw) as Household[];
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed.map((h) => ({
          ...h,
          settings: normalizeHouseholdSettings(h.settings),
        }))
      : [makeLocalHousehold()];
  } catch {
    return [makeLocalHousehold()];
  }
}

function saveLocalHouseholds(list: Household[]): void {
  try {
    window.localStorage.setItem(LOCAL_HOUSEHOLDS_KEY, JSON.stringify(list));
  } catch {
    // Ignorera lagringsfel
  }
}

function mapHouseholdRow(row: RawHouseholdRow, role: HouseholdRole): Household {
  return {
    id: row.id,
    name: row.name,
    created_by: row.created_by,
    role,
    settings: normalizeHouseholdSettings(row.settings),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapRole(raw: string): HouseholdRole {
  return raw === 'owner' ? 'owner' : 'member';
}

function getInitial(name: string, email: string): string {
  const src = name.trim() || email.trim() || 'A';
  return src.slice(0, 1).toUpperCase();
}

export async function fetchUserHouseholds(userId: string): Promise<Household[]> {
  if (!isSupabaseConfigured || !supabase) {
    return readLocalHouseholds();
  }

  // Hämta alltid via household_members för userId så att även is_super_admin
  // endast ser sina egna hushåll i vanliga appen.
  const { data: memberships, error: memError } = await supabase
    .from('household_members')
    .select('household_id, role, joined_at')
    .eq('user_id', userId)
    .order('joined_at', { ascending: true });

  if (memError) {
    throw new Error(`Kunde inte hämta dina kokböcker: ${memError.message}`);
  }

  const memRows = (memberships ?? []) as Array<{
    household_id: string;
    role: string;
    joined_at: string;
  }>;
  if (memRows.length === 0) return [];

  const roleById = new Map<string, HouseholdRole>();
  const orderIds: string[] = [];
  for (const m of memRows) {
    roleById.set(m.household_id, mapRole(m.role));
    orderIds.push(m.household_id);
  }

  const { data: householdRows, error: hhError } = await supabase
    .from('households')
    .select('id, name, created_by, settings, created_at, updated_at')
    .in('id', orderIds);

  if (hhError) {
    throw new Error(`Kunde inte hämta kokböcker: ${hhError.message}`);
  }

  const byId = new Map<string, RawHouseholdRow>();
  for (const row of (householdRows ?? []) as RawHouseholdRow[]) {
    byId.set(row.id, row);
  }

  return orderIds
    .map((id) => {
      const row = byId.get(id);
      if (!row) return null;
      return mapHouseholdRow(row, roleById.get(id) ?? 'member');
    })
    .filter((item): item is Household => item !== null);
}

export async function fetchHouseholdMembers(
  householdId: string
): Promise<HouseholdMember[]> {
  if (!isSupabaseConfigured || !supabase) {
    const now = new Date().toISOString();
    return ALLOWED_MEMBERS.map((m, idx) => ({
      household_id: householdId,
      user_id: `local-${m.email}`,
      email: m.email,
      role: idx === 0 ? 'owner' : 'member',
      display_name: m.name,
      initial: m.initial,
      avatar_bg: m.avatarBg,
      joined_at: now,
    }));
  }

  const { data: memData, error: memError } = await supabase
    .from('household_members')
    .select('household_id, user_id, role, display_name, avatar_bg, joined_at')
    .eq('household_id', householdId)
    .order('joined_at', { ascending: true });

  if (memError) {
    throw new Error(`Kunde inte hämta medlemmar: ${memError.message}`);
  }

  const rows = (memData ?? []) as RawMembershipRow[];
  if (rows.length === 0) return [];

  const userIds = rows.map((r) => r.user_id);
  const { data: profData } = await supabase
    .from('profiles')
    .select('user_id, email, display_name')
    .in('user_id', userIds);

  const profileById = new Map<string, RawProfileRow>();
  for (const p of (profData ?? []) as RawProfileRow[]) {
    profileById.set(p.user_id, p);
  }

  return rows.map((row) => {
    const prof = profileById.get(row.user_id);
    const email = (prof?.email ?? '').toLowerCase();
    const displayName =
      row.display_name?.trim() ||
      prof?.display_name?.trim() ||
      (email ? email.split('@')[0] : 'Medlem');
    return {
      household_id: row.household_id,
      user_id: row.user_id,
      email,
      role: mapRole(row.role),
      display_name: displayName,
      initial: getInitial(displayName, email),
      avatar_bg: row.avatar_bg || pickAvatarColor(email || displayName),
      joined_at: row.joined_at,
    };
  });
}

export async function fetchHouseholdInvitations(
  householdId: string
): Promise<HouseholdInvitation[]> {
  if (!isSupabaseConfigured || !supabase) return [];

  const { data, error } = await supabase
    .from('household_invitations')
    .select(
      'id, household_id, email, token, role, invited_by, expires_at, accepted_at, accepted_by, created_at'
    )
    .eq('household_id', householdId)
    .is('accepted_at', null)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Kunde inte hämta inbjudningar: ${error.message}`);
  }

  return ((data ?? []) as RawInvitationRow[]).map((row) => ({
    ...row,
    role: mapRole(row.role),
  }));
}

export async function setActiveHouseholdInProfile(
  userId: string,
  householdId: string
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  await supabase
    .from('profiles')
    .update({
      active_household_id: householdId,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId);
}

export async function createHouseholdInStore(name: string): Promise<Household> {
  const cleanName = name.trim();
  if (!cleanName) {
    throw new Error('Ange ett namn på kokboken.');
  }
  if (cleanName.length > 80) {
    throw new Error('Namnet får vara högst 80 tecken.');
  }

  if (!isSupabaseConfigured || !supabase) {
    const now = new Date().toISOString();
    const created: Household = {
      id: `local-hh-${Date.now()}`,
      name: cleanName,
      created_by: 'local',
      role: 'owner',
      settings: normalizeHouseholdSettings({ ourgroceries_enabled: false }),
      created_at: now,
      updated_at: now,
    };
    const existing = readLocalHouseholds();
    saveLocalHouseholds([...existing, created]);
    return created;
  }

  const { data, error } = await supabase.rpc('create_household', {
    p_name: cleanName,
  });

  if (error || !data) {
    throw new Error(
      `Kunde inte skapa kokboken: ${error?.message ?? 'Okänt fel'}`
    );
  }

  return mapHouseholdRow(data as RawHouseholdRow, 'owner');
}

export async function renameHouseholdInStore(
  householdId: string,
  name: string
): Promise<void> {
  const cleanName = name.trim();
  if (!cleanName) {
    throw new Error('Ange ett namn på kokboken.');
  }
  if (cleanName.length > 80) {
    throw new Error('Namnet får vara högst 80 tecken.');
  }

  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalHouseholds();
    saveLocalHouseholds(
      existing.map((h) =>
        h.id === householdId
          ? { ...h, name: cleanName, updated_at: new Date().toISOString() }
          : h
      )
    );
    return;
  }

  const { error } = await supabase
    .from('households')
    .update({
      name: cleanName,
      updated_at: new Date().toISOString(),
    })
    .eq('id', householdId);

  if (error) {
    throw new Error(`Kunde inte byta namn: ${error.message}`);
  }
}

export async function updateHouseholdSettingsInStore(
  householdId: string,
  settings: HouseholdSettings
): Promise<HouseholdSettings> {
  const normalized = normalizeHouseholdSettings(settings);

  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalHouseholds();
    saveLocalHouseholds(
      existing.map((h) =>
        h.id === householdId
          ? {
              ...h,
              settings: normalized,
              updated_at: new Date().toISOString(),
            }
          : h
      )
    );
    return normalized;
  }

  const { error } = await supabase
    .from('households')
    .update({
      settings: normalized,
      updated_at: new Date().toISOString(),
    })
    .eq('id', householdId);

  if (error) {
    throw new Error(`Kunde inte spara inställningarna: ${error.message}`);
  }

  return normalized;
}

export async function createHouseholdInvitationInStore(params: {
  householdId: string;
  email?: string | null;
  role: HouseholdRole;
  invitedBy: string | null;
}): Promise<HouseholdInvitation> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Inbjudningar kräver anslutning till Supabase.');
  }

  const rawEmail = params.email ? normalizeEmail(params.email) : '';
  const cleanEmail = rawEmail ? rawEmail : null;
  if (cleanEmail && !cleanEmail.includes('@')) {
    throw new Error('Ange en giltig e-postadress eller lämna fältet tomt.');
  }

  const { data, error } = await supabase
    .from('household_invitations')
    .insert({
      household_id: params.householdId,
      email: cleanEmail,
      role: params.role,
      invited_by: params.invitedBy,
    })
    .select(
      'id, household_id, email, token, role, invited_by, expires_at, accepted_at, accepted_by, created_at'
    )
    .single();

  if (error || !data) {
    throw new Error(
      `Kunde inte skapa inbjudan: ${error?.message ?? 'Okänt fel'}`
    );
  }

  const row = data as RawInvitationRow;
  return {
    ...row,
    role: mapRole(row.role),
  };
}

export async function revokeHouseholdInvitationInStore(
  invitationId: string
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const { error } = await supabase
    .from('household_invitations')
    .delete()
    .eq('id', invitationId);

  if (error) {
    throw new Error(`Kunde inte återkalla inbjudan: ${error.message}`);
  }
}

export async function removeHouseholdMemberInStore(
  householdId: string,
  userId: string
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const { error } = await supabase
    .from('household_members')
    .delete()
    .eq('household_id', householdId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Kunde inte ta bort medlemmen: ${error.message}`);
  }
}
