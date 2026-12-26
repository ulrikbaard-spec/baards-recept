import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { RecipeIngredient, RecipeStep } from '@/types/recipe';

export interface SharedRecipePayload {
  sharedFromHouseholdName: string;
  recipe: {
    id: string;
    title: string;
    category: string;
    tags: string[];
    servings: number;
    display_servings: number | null;
    prep_minutes: number | null;
    cook_minutes: number | null;
    source_name: string | null;
    source_url: string | null;
    image_url: string | null;
    notes: string | null;
    ingredients: RecipeIngredient[];
    steps: RecipeStep[];
  };
}

export interface RecipeShareLinkRecord {
  id: string;
  recipe_id: string;
  household_id: string;
  token: string;
  revoked_at: string | null;
  created_at: string;
}

async function extractFunctionError(error: unknown): Promise<string> {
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
    : 'Kunde inte hantera delningslänken just nu.';
}

export async function getActiveRecipeShareLink(
  recipeId: string
): Promise<RecipeShareLinkRecord | null> {
  if (!isSupabaseConfigured || !supabase || !recipeId) return null;
  const { data, error } = await supabase
    .from('recipe_share_links')
    .select('id, recipe_id, household_id, token, revoked_at, created_at')
    .eq('recipe_id', recipeId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data as RecipeShareLinkRecord;
}

export async function getOrCreateRecipeShareLink(
  recipeId: string,
  householdId: string
): Promise<RecipeShareLinkRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Delningslänkar kräver anslutning till Supabase.');
  }

  const existing = await getActiveRecipeShareLink(recipeId);
  if (existing) return existing;

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const { data, error } = await supabase
    .from('recipe_share_links')
    .insert({
      recipe_id: recipeId,
      household_id: householdId,
      created_by: session?.user?.id ?? null,
    })
    .select('id, recipe_id, household_id, token, revoked_at, created_at')
    .single();

  if (error || !data) {
    throw new Error(
      error?.message || 'Kunde inte skapa delningslänken.'
    );
  }
  return data as RecipeShareLinkRecord;
}

export async function revokeRecipeShareLink(recipeId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !recipeId) {
    throw new Error('Delningslänkar kräver anslutning till Supabase.');
  }

  const { error } = await supabase
    .from('recipe_share_links')
    .update({ revoked_at: new Date().toISOString() })
    .eq('recipe_id', recipeId)
    .is('revoked_at', null);

  if (error) {
    throw new Error(`Kunde inte stänga av delningslänken: ${error.message}`);
  }
}

export async function fetchSharedRecipe(
  token: string
): Promise<SharedRecipePayload> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Delningslänkar kräver anslutning till Supabase.');
  }

  const { data, error } = await supabase.functions.invoke<
    SharedRecipePayload & { error?: string }
  >('shared-recipe', {
    body: { action: 'get', token },
  });

  if (error) {
    throw new Error(await extractFunctionError(error));
  }
  if (!data?.recipe) {
    throw new Error(
      data?.error || 'Delningslänken hittades inte eller har stängts av.'
    );
  }
  return {
    sharedFromHouseholdName: data.sharedFromHouseholdName,
    recipe: data.recipe,
  };
}

export async function saveSharedRecipeToHousehold(
  token: string,
  targetHouseholdId?: string
): Promise<{ ok: true; recipeId: string; householdId: string }> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Delningslänkar kräver anslutning till Supabase.');
  }

  const { data, error } = await supabase.functions.invoke<{
    ok?: boolean;
    recipeId?: string;
    householdId?: string;
    error?: string;
  }>('shared-recipe', {
    body: {
      action: 'save_to_household',
      token,
      targetHouseholdId,
    },
  });

  if (error) {
    throw new Error(await extractFunctionError(error));
  }
  if (!data?.ok || !data.recipeId || !data.householdId) {
    throw new Error(
      data?.error || 'Kunde inte spara receptet i din kokbok.'
    );
  }
  return {
    ok: true,
    recipeId: data.recipeId,
    householdId: data.householdId,
  };
}
