import { isSupabaseConfigured, supabase } from '@/services/supabase';

export interface TranslatedIngredient {
  id: string;
  group_name: string | null;
  item: string;
  note: string | null;
}

export interface TranslatedStep {
  id: string;
  step_number: number;
  instruction: string;
}

export interface TranslatedRecipeData {
  recipe_id: string;
  target_lang: string;
  title: string;
  notes: string | null;
  ingredients: TranslatedIngredient[];
  steps: TranslatedStep[];
}

const LOCAL_TRANSLATIONS_KEY = 'baards_recipe_translations_v1';

function readLocalTranslation(recipeId: string): TranslatedRecipeData | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_TRANSLATIONS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, TranslatedRecipeData>;
    return map[recipeId] ?? null;
  } catch {
    return null;
  }
}

export async function fetchCachedTranslation(
  recipeId: string
): Promise<TranslatedRecipeData | null> {
  if (!recipeId) return null;
  if (!isSupabaseConfigured || !supabase) {
    return readLocalTranslation(recipeId);
  }

  const { data } = await supabase
    .from('recipe_translations')
    .select('recipe_id, target_lang, title, notes, ingredients, steps')
    .eq('recipe_id', recipeId)
    .eq('target_lang', 'sv')
    .maybeSingle();

  if (!data) return null;

  return {
    recipe_id: data.recipe_id as string,
    target_lang: data.target_lang as string,
    title: data.title as string,
    notes: (data.notes as string | null) ?? null,
    ingredients: Array.isArray(data.ingredients)
      ? (data.ingredients as TranslatedIngredient[])
      : [],
    steps: Array.isArray(data.steps) ? (data.steps as TranslatedStep[]) : [],
  };
}

export async function requestSwedishTranslation(
  recipeId: string
): Promise<TranslatedRecipeData> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('AI-översättning kräver att Supabase är inkopplad.');
  }

  const { data, error } = await supabase.functions.invoke<{
    cached?: boolean;
    translation?: TranslatedRecipeData;
    error?: string;
  }>('translate-recipe', {
    body: { recipeId, targetLang: 'sv' },
  });

  if (error) {
    let detailedMessage: string | undefined;
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const parsed = (await ctx.clone().json()) as { error?: string };
        if (parsed?.error) detailedMessage = parsed.error;
      } catch {
        // Ignorera om svaret inte är JSON
      }
    }
    throw new Error(
      detailedMessage || error.message || 'Kunde inte översätta receptet.'
    );
  }

  if (!data || data.error || !data.translation) {
    throw new Error(data?.error || 'Kunde inte hämta översättningen.');
  }

  return data.translation;
}
