import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { CookLogEntry, RecipeUserState } from '@/types/recipe';

const LOCAL_STATES_KEY = 'baards_recipe_states_v1';
const LOCAL_COOK_LOGS_KEY = 'baards_cook_logs_v1';

interface ProfileRow {
  user_id: string;
  email: string;
}

interface RawUserStateRow {
  recipe_id: string;
  user_id: string;
  rating: number | null;
  tried: boolean;
  personal_note: string | null;
  updated_at: string;
}

interface RawCookLogRow {
  id: string;
  recipe_id: string;
  cooked_by: string;
  cooked_at: string;
}

function readLocalStates(): RecipeUserState[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecipeUserState[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalStates(states: RecipeUserState[]): void {
  try {
    window.localStorage.setItem(LOCAL_STATES_KEY, JSON.stringify(states));
  } catch {
    // Ignorera lagringsfel
  }
}

function readLocalCookLogs(): CookLogEntry[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_COOK_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CookLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalCookLogs(logs: CookLogEntry[]): void {
  try {
    window.localStorage.setItem(LOCAL_COOK_LOGS_KEY, JSON.stringify(logs));
  } catch {
    // Ignorera lagringsfel
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function fetchAllRecipeState(recipeIds?: string[]): Promise<{
  states: RecipeUserState[];
  logs: CookLogEntry[];
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      states: readLocalStates(),
      logs: readLocalCookLogs(),
    };
  }

  if (recipeIds && recipeIds.length === 0) {
    return { states: [], logs: [] };
  }

  const statesQuery = recipeIds
    ? supabase.from('recipe_user_state').select('*').in('recipe_id', recipeIds)
    : supabase.from('recipe_user_state').select('*');

  const logsQuery = recipeIds
    ? supabase
        .from('cook_log')
        .select('*')
        .in('recipe_id', recipeIds)
        .order('cooked_at', { ascending: false })
    : supabase
        .from('cook_log')
        .select('*')
        .order('cooked_at', { ascending: false });

  const [profilesRes, statesRes, logsRes] = await Promise.all([
    supabase.from('profiles').select('user_id, email'),
    statesQuery,
    logsQuery,
  ]);

  const emailByUserId = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as ProfileRow[]) {
    emailByUserId.set(p.user_id, p.email.toLowerCase());
  }

  const states: RecipeUserState[] = ((statesRes.data ?? []) as RawUserStateRow[])
    .map((row) => {
      const email = emailByUserId.get(row.user_id);
      if (!email) return null;
      return {
        recipe_id: row.recipe_id,
        user_email: email,
        rating: row.rating !== null ? Number(row.rating) : null,
        tried: Boolean(row.tried),
        personal_note: row.personal_note,
        updated_at: row.updated_at,
      };
    })
    .filter((item): item is RecipeUserState => item !== null);

  const logs: CookLogEntry[] = ((logsRes.data ?? []) as RawCookLogRow[])
    .map((row) => {
      const email = emailByUserId.get(row.cooked_by);
      if (!email) return null;
      return {
        id: row.id,
        recipe_id: row.recipe_id,
        cooked_by_email: email,
        cooked_at: row.cooked_at,
      };
    })
    .filter((item): item is CookLogEntry => item !== null);

  return { states, logs };
}

export async function upsertUserRecipeState(params: {
  recipeId: string;
  userEmail: string;
  rating: number | null;
  tried: boolean;
  personalNote: string | null;
}): Promise<RecipeUserState> {
  const normalizedEmail = params.userEmail.toLowerCase();
  const now = new Date().toISOString();

  const nextState: RecipeUserState = {
    recipe_id: params.recipeId,
    user_email: normalizedEmail,
    rating: params.rating,
    tried: params.tried,
    personal_note: params.personalNote,
    updated_at: now,
  };

  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalStates().filter(
      (s) =>
        !(
          s.recipe_id === params.recipeId &&
          s.user_email.toLowerCase() === normalizedEmail
        )
    );
    saveLocalStates([nextState, ...existing]);
    return nextState;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user?.id) {
    throw new Error('Du måste vara inloggad för att spara betyg och status.');
  }

  const { error } = await supabase.from('recipe_user_state').upsert(
    {
      recipe_id: params.recipeId,
      user_id: session.user.id,
      rating: params.rating,
      tried: params.tried,
      personal_note: params.personalNote,
      updated_at: now,
    },
    { onConflict: 'recipe_id,user_id' }
  );

  if (error) {
    throw new Error(`Kunde inte spara ändringen: ${error.message}`);
  }

  return nextState;
}

export async function logCookedToday(
  recipeId: string,
  userEmail: string,
  cookedAtIso?: string
): Promise<CookLogEntry> {
  const normalizedEmail = userEmail.toLowerCase();
  const cookedAt = cookedAtIso ?? new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const entry: CookLogEntry = {
      id: makeId(),
      recipe_id: recipeId,
      cooked_by_email: normalizedEmail,
      cooked_at: cookedAt,
    };
    const existing = readLocalCookLogs();
    saveLocalCookLogs([entry, ...existing]);
    return entry;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user?.id) {
    throw new Error('Du måste vara inloggad för att logga matlagning.');
  }

  const { data, error } = await supabase
    .from('cook_log')
    .insert({
      recipe_id: recipeId,
      cooked_by: session.user.id,
      cooked_at: cookedAt,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Kunde inte logga matlagningen: ${error?.message ?? 'Okänt fel'}`);
  }

  const row = data as RawCookLogRow;
  return {
    id: row.id,
    recipe_id: row.recipe_id,
    cooked_by_email: normalizedEmail,
    cooked_at: row.cooked_at,
  };
}

export async function deleteCookLogEntry(logId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    saveLocalCookLogs(readLocalCookLogs().filter((entry) => entry.id !== logId));
    return;
  }

  const { error } = await supabase.from('cook_log').delete().eq('id', logId);
  if (error) {
    throw new Error(`Kunde inte ta bort loggningen: ${error.message}`);
  }
}
