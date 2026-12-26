import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { RecipeIngredient, RecipeStep } from '@/types/recipe';

export interface GlobalRecipeSummary {
  id: string;
  title: string;
  category: string;
  tags: string[];
  servings: number;
  display_servings: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  image_url: string | null;
  ingredient_count: number;
  step_count: number;
  in_my_cookbook: boolean;
  my_recipe_id: string | null;
  duplicate_count: number;
  created_at: string;
}

export interface GlobalRecipeDetail {
  in_my_cookbook: boolean;
  my_recipe_id: string | null;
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
    : 'Kunde inte hämta globala recept just nu.';
}

export async function searchGlobalRecipes(params: {
  query?: string;
  category?: string;
  householdId?: string | null;
}): Promise<{ items: GlobalRecipeSummary[]; total: number }> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Global receptsökning kräver anslutning till Supabase.');
  }

  const { data, error } = await supabase.functions.invoke<{
    items?: GlobalRecipeSummary[];
    total?: number;
    error?: string;
  }>('global-recipes', {
    body: {
      action: 'search',
      query: params.query ?? '',
      category: params.category ?? 'Alla',
      householdId: params.householdId ?? undefined,
    },
  });

  if (error) {
    throw new Error(await extractFunctionError(error));
  }
  if (!data || !Array.isArray(data.items)) {
    throw new Error(data?.error || 'Kunde inte söka bland globala recept.');
  }
  return { items: data.items, total: data.total ?? data.items.length };
}

export async function fetchGlobalRecipe(
  recipeId: string,
  householdId?: string | null
): Promise<GlobalRecipeDetail> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Global receptvisning kräver anslutning till Supabase.');
  }

  const { data, error } = await supabase.functions.invoke<
    GlobalRecipeDetail & { error?: string }
  >('global-recipes', {
    body: {
      action: 'get',
      recipeId,
      householdId: householdId ?? undefined,
    },
  });

  if (error) {
    throw new Error(await extractFunctionError(error));
  }
  if (!data?.recipe) {
    throw new Error(
      data?.error || 'Receptet hittades inte eller delas inte längre globalt.'
    );
  }
  return {
    in_my_cookbook: Boolean(data.in_my_cookbook),
    my_recipe_id: data.my_recipe_id ?? null,
    recipe: data.recipe,
  };
}

export async function saveGlobalRecipeToHousehold(
  recipeId: string,
  targetHouseholdId?: string
): Promise<{ ok: true; recipeId: string; householdId: string }> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Kräver anslutning till Supabase.');
  }

  const { data, error } = await supabase.functions.invoke<{
    ok?: boolean;
    recipeId?: string;
    householdId?: string;
    error?: string;
  }>('global-recipes', {
    body: {
      action: 'save_to_household',
      recipeId,
      targetHouseholdId,
    },
  });

  if (error) {
    throw new Error(await extractFunctionError(error));
  }
  if (!data?.ok || !data.recipeId || !data.householdId) {
    throw new Error(data?.error || 'Kunde inte spara receptet i din kokbok.');
  }
  return {
    ok: true,
    recipeId: data.recipeId,
    householdId: data.householdId,
  };
}
