import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type {
  MealPlanEntry,
  MealWish,
  NewMealPlanEntryInput,
} from '@/types/mealPlan';

const LOCAL_ENTRIES_KEY = 'baards_meal_plan_entries_v1';
const LOCAL_WISHES_KEY = 'baards_meal_wishes_v1';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readLocalArray<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalArray<T>(key: string, items: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignorera lagringsfel
  }
}

export async function fetchWeekMealData(
  weekStart: string,
  householdId: string | null
): Promise<{
  entries: MealPlanEntry[];
  wishes: MealWish[];
}> {
  if (!isSupabaseConfigured || !supabase) {
    const allEntries = readLocalArray<MealPlanEntry>(LOCAL_ENTRIES_KEY);
    const allWishes = readLocalArray<MealWish>(LOCAL_WISHES_KEY);
    return {
      entries: allEntries
        .filter((e) => e.week_start === weekStart)
        .sort((a, b) => a.day_of_week - b.day_of_week || a.created_at.localeCompare(b.created_at)),
      wishes: allWishes
        .filter((w) => w.week_start === weekStart)
        .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    };
  }
  if (!householdId) {
    return { entries: [], wishes: [] };
  }

  const [entriesRes, wishesRes] = await Promise.all([
    supabase
      .from('meal_plan_entries')
      .select('*')
      .eq('household_id', householdId)
      .eq('week_start', weekStart)
      .order('day_of_week', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('meal_wishes')
      .select('*')
      .eq('household_id', householdId)
      .eq('week_start', weekStart)
      .order('created_at', { ascending: true }),
  ]);

  if (entriesRes.error) {
    throw new Error(`Kunde inte hämta veckomenyn: ${entriesRes.error.message}`);
  }
  if (wishesRes.error) {
    throw new Error(`Kunde inte hämta önskelistan: ${wishesRes.error.message}`);
  }

  return {
    entries: ((entriesRes.data ?? []) as MealPlanEntry[]).map((row) => ({
      ...row,
      day_of_week: Number(row.day_of_week),
      servings: Number(row.servings),
    })),
    wishes: (wishesRes.data ?? []) as MealWish[],
  };
}

export async function insertMealPlanEntry(
  input: NewMealPlanEntryInput,
  userEmail: string,
  householdId: string | null
): Promise<MealPlanEntry> {
  const email = userEmail.trim().toLowerCase();
  const servings = Math.min(20, Math.max(1, Math.round(input.servings ?? 4)));
  const cleanCustomTitle = input.custom_title?.trim() || null;
  const cleanNote = input.note?.trim() || null;
  const now = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const entry: MealPlanEntry = {
      id: makeId('mp'),
      week_start: input.week_start,
      day_of_week: input.day_of_week,
      recipe_id: input.recipe_id ?? null,
      custom_title: cleanCustomTitle,
      servings,
      note: cleanNote,
      added_by_email: email,
      created_at: now,
      updated_at: now,
    };
    const existing = readLocalArray<MealPlanEntry>(LOCAL_ENTRIES_KEY);
    saveLocalArray(LOCAL_ENTRIES_KEY, [...existing, entry]);
    return entry;
  }

  if (!householdId) {
    throw new Error('Ingen aktiv kokbok vald.');
  }

  const { data, error } = await supabase
    .from('meal_plan_entries')
    .insert({
      household_id: householdId,
      week_start: input.week_start,
      day_of_week: input.day_of_week,
      recipe_id: input.recipe_id ?? null,
      custom_title: cleanCustomTitle,
      servings,
      note: cleanNote,
      added_by_email: email,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Kunde inte lägga till i veckomenyn: ${error?.message ?? 'Okänt fel'}`);
  }

  return {
    ...(data as MealPlanEntry),
    day_of_week: Number((data as MealPlanEntry).day_of_week),
    servings: Number((data as MealPlanEntry).servings),
  };
}

export async function updateMealPlanEntryServings(
  id: string,
  servings: number
): Promise<void> {
  const clamped = Math.min(20, Math.max(1, Math.round(servings)));
  const now = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalArray<MealPlanEntry>(LOCAL_ENTRIES_KEY);
    saveLocalArray(
      LOCAL_ENTRIES_KEY,
      existing.map((e) =>
        e.id === id ? { ...e, servings: clamped, updated_at: now } : e
      )
    );
    return;
  }

  const { error } = await supabase
    .from('meal_plan_entries')
    .update({ servings: clamped, updated_at: now })
    .eq('id', id);

  if (error) {
    throw new Error(`Kunde inte uppdatera portioner: ${error.message}`);
  }
}

export async function deleteMealPlanEntry(id: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalArray<MealPlanEntry>(LOCAL_ENTRIES_KEY);
    saveLocalArray(
      LOCAL_ENTRIES_KEY,
      existing.filter((e) => e.id !== id)
    );
    return;
  }

  const { error } = await supabase
    .from('meal_plan_entries')
    .delete()
    .eq('id', id);

  if (error) {
    throw new Error(`Kunde inte ta bort rätten: ${error.message}`);
  }
}

export async function clearWeekMealEntries(
  weekStart: string,
  householdId: string | null
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalArray<MealPlanEntry>(LOCAL_ENTRIES_KEY);
    saveLocalArray(
      LOCAL_ENTRIES_KEY,
      existing.filter((e) => e.week_start !== weekStart)
    );
    return;
  }
  if (!householdId) return;

  const { error } = await supabase
    .from('meal_plan_entries')
    .delete()
    .eq('household_id', householdId)
    .eq('week_start', weekStart);

  if (error) {
    throw new Error(`Kunde inte rensa veckan: ${error.message}`);
  }
}

export async function toggleMealWishInStore(
  weekStart: string,
  recipeId: string,
  userEmail: string,
  currentlyWished: boolean,
  householdId: string | null
): Promise<void> {
  const email = userEmail.trim().toLowerCase();

  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalArray<MealWish>(LOCAL_WISHES_KEY);
    if (currentlyWished) {
      saveLocalArray(
        LOCAL_WISHES_KEY,
        existing.filter(
          (w) =>
            !(
              w.week_start === weekStart &&
              w.recipe_id === recipeId &&
              w.user_email.toLowerCase() === email
            )
        )
      );
    } else {
      const next: MealWish = {
        id: makeId('wish'),
        week_start: weekStart,
        recipe_id: recipeId,
        user_email: email,
        created_at: new Date().toISOString(),
      };
      saveLocalArray(LOCAL_WISHES_KEY, [...existing, next]);
    }
    return;
  }

  if (!householdId) {
    throw new Error('Ingen aktiv kokbok vald.');
  }

  if (currentlyWished) {
    const { error } = await supabase
      .from('meal_wishes')
      .delete()
      .eq('household_id', householdId)
      .eq('week_start', weekStart)
      .eq('recipe_id', recipeId)
      .eq('user_email', email);

    if (error) {
      throw new Error(`Kunde inte ta bort önskan: ${error.message}`);
    }
  } else {
    const { error } = await supabase.from('meal_wishes').upsert(
      {
        household_id: householdId,
        week_start: weekStart,
        recipe_id: recipeId,
        user_email: email,
      },
      { onConflict: 'household_id,week_start,recipe_id,user_email' }
    );

    if (error) {
      throw new Error(`Kunde inte spara önskan: ${error.message}`);
    }
  }
}
