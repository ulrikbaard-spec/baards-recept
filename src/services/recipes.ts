import type { RecipeCategory } from '@/config/family';
import { SEED_RECIPES } from '@/data/seedRecipes';
import { buildCopyDraftFromRecipe, normalizeTags } from '@/lib/recipeTools';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { Recipe, RecipeDraft, RecipeIngredient, RecipeStep } from '@/types/recipe';

const LOCAL_RECIPES_KEY = 'baards_recipes_v1';

interface SupabaseIngredientRow {
  id: string;
  group_name: string | null;
  quantity: number | null;
  quantity_max: number | null;
  unit: string | null;
  item: string;
  note: string | null;
  original_text: string | null;
  sort_order: number;
}

interface SupabaseStepRow {
  id: string;
  step_number: number;
  instruction: string;
  duration_minutes: number | null;
}

interface SupabaseRecipeRow {
  id: string;
  created_by: string | null;
  title: string;
  category: string;
  tags: string[] | null;
  servings: number;
  display_servings?: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  source_name: string | null;
  source_url: string | null;
  image_path: string | null;
  external_image_url: string | null;
  notes: string | null;
  is_global?: boolean | null;
  origin_recipe_id?: string | null;
  created_at: string;
  updated_at: string;
  recipe_ingredients?: SupabaseIngredientRow[];
  recipe_steps?: SupabaseStepRow[];
}

function loadLocalRecipes(): Recipe[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_RECIPES_KEY);
    if (!raw) {
      window.localStorage.setItem(LOCAL_RECIPES_KEY, JSON.stringify(SEED_RECIPES));
      return [...SEED_RECIPES];
    }
    const parsed = JSON.parse(raw) as Recipe[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [...SEED_RECIPES];
  } catch {
    return [...SEED_RECIPES];
  }
}

function saveLocalRecipes(recipes: Recipe[]): void {
  try {
    window.localStorage.setItem(LOCAL_RECIPES_KEY, JSON.stringify(recipes));
  } catch {
    throw new Error('Kunde inte spara receptet lokalt (lagringsutrymmet kan vara fullt).');
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function resolveSignedImageUrl(
  imagePath: string | null,
  externalUrl: string | null
): Promise<string | null> {
  if (imagePath && supabase) {
    const { data } = await supabase.storage
      .from('recipe-images')
      .createSignedUrl(imagePath, 60 * 60);
    if (data?.signedUrl) return data.signedUrl;
  }
  return externalUrl;
}

async function mapSupabaseRow(row: SupabaseRecipeRow): Promise<Recipe> {
  const imageUrl = await resolveSignedImageUrl(
    row.image_path,
    row.external_image_url
  );

  const ingredients: RecipeIngredient[] = [...(row.recipe_ingredients ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((ing) => ({
      id: ing.id,
      group_name: ing.group_name,
      quantity: ing.quantity !== null ? Number(ing.quantity) : null,
      quantity_max: ing.quantity_max !== null ? Number(ing.quantity_max) : null,
      unit: ing.unit,
      item: ing.item,
      note: ing.note,
      original_text: ing.original_text,
      sort_order: ing.sort_order,
    }));

  const steps: RecipeStep[] = [...(row.recipe_steps ?? [])]
    .sort((a, b) => a.step_number - b.step_number)
    .map((s) => ({
      id: s.id,
      step_number: s.step_number,
      instruction: s.instruction,
      duration_minutes: s.duration_minutes,
    }));

  return {
    id: row.id,
    title: row.title,
    category: row.category as RecipeCategory,
    tags: normalizeTags(row.tags ?? []),
    servings: row.servings,
    display_servings:
      typeof row.display_servings === 'number' ? row.display_servings : null,
    prep_minutes: row.prep_minutes,
    cook_minutes: row.cook_minutes,
    source_name: row.source_name,
    source_url: row.source_url,
    image_url: imageUrl,
    image_path: row.image_path,
    notes: row.notes,
    is_global: row.is_global !== false,
    origin_recipe_id: row.origin_recipe_id ?? null,
    ingredients,
    steps,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function draftToLocalRecipe(
  id: string,
  draft: RecipeDraft,
  authorEmail: string | null,
  createdAt: string
): Recipe {
  const now = new Date().toISOString();
  return {
    id,
    title: draft.title.trim(),
    category: draft.category,
    tags: normalizeTags(draft.tags),
    servings: draft.servings,
    display_servings:
      typeof draft.display_servings === 'number' ? draft.display_servings : null,
    prep_minutes: draft.prep_minutes,
    cook_minutes: draft.cook_minutes,
    source_name: draft.source_name,
    source_url: draft.source_url,
    image_url: draft.image_url,
    image_path: draft.image_path ?? null,
    notes: draft.notes,
    is_global: draft.is_global ?? true,
    origin_recipe_id: draft.origin_recipe_id ?? null,
    ingredients: draft.ingredients.map((ing, idx) => ({
      ...ing,
      id: makeId(),
      sort_order: idx,
    })),
    steps: draft.steps.map((step, idx) => ({
      ...step,
      id: makeId(),
      step_number: idx + 1,
    })),
    created_by: authorEmail,
    created_at: createdAt,
    updated_at: now,
  };
}

async function uploadImageToSupabase(
  blob: Blob,
  recipeId: string,
  householdId: string | null
): Promise<string> {
  if (!supabase) throw new Error('Supabase är inte konfigurerad.');
  const path = householdId
    ? `${householdId}/${recipeId}/${Date.now()}.jpg`
    : `${recipeId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from('recipe-images')
    .upload(path, blob, { contentType: 'image/jpeg', upsert: true });

  if (error) {
    throw new Error(`Kunde inte ladda upp bilden: ${error.message}`);
  }
  return path;
}

export async function lookupRecipeHouseholdId(
  recipeId: string
): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase || !recipeId) return null;
  const { data, error } = await supabase
    .from('recipes')
    .select('household_id')
    .eq('id', recipeId)
    .maybeSingle();
  if (error || !data) return null;
  return (data as { household_id?: string | null }).household_id ?? null;
}

export async function fetchRecipes(
  householdId: string | null
): Promise<Recipe[]> {
  if (!isSupabaseConfigured || !supabase) {
    return loadLocalRecipes();
  }
  if (!householdId) {
    return [];
  }

  const { data, error } = await supabase
    .from('recipes')
    .select('*, recipe_ingredients(*), recipe_steps(*)')
    .eq('household_id', householdId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Kunde inte hämta recept: ${error.message}`);
  }

  const rows = (data ?? []) as SupabaseRecipeRow[];
  return Promise.all(rows.map(mapSupabaseRow));
}

export async function createRecipe(
  draft: RecipeDraft,
  authorEmail: string | null,
  householdId: string | null
): Promise<Recipe> {
  if (!isSupabaseConfigured || !supabase) {
    const existing = loadLocalRecipes();
    const created = draftToLocalRecipe(
      makeId(),
      draft,
      authorEmail,
      new Date().toISOString()
    );
    saveLocalRecipes([created, ...existing]);
    return created;
  }

  if (!householdId) {
    throw new Error('Ingen aktiv kokbok vald. Skapa eller välj en kokbok först.');
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const recipeId = makeId();
  let imagePath = draft.image_path ?? null;
  let externalUrl = draft.image_url;

  if (draft.imageFile) {
    imagePath = await uploadImageToSupabase(draft.imageFile, recipeId, householdId);
    externalUrl = null;
  }

  const { data: inserted, error: insertError } = await supabase
    .from('recipes')
    .insert({
      id: recipeId,
      household_id: householdId,
      created_by: session?.user?.id ?? null,
      title: draft.title.trim(),
      category: draft.category,
      tags: normalizeTags(draft.tags),
      servings: draft.servings,
      display_servings:
        typeof draft.display_servings === 'number' ? draft.display_servings : null,
      prep_minutes: draft.prep_minutes,
      cook_minutes: draft.cook_minutes,
      source_name: draft.source_name,
      source_url: draft.source_url,
      image_path: imagePath,
      external_image_url: externalUrl,
      notes: draft.notes,
      is_global: draft.is_global ?? true,
      origin_recipe_id: draft.origin_recipe_id ?? null,
    })
    .select('*')
    .single();

  if (insertError || !inserted) {
    throw new Error(`Kunde inte spara receptet: ${insertError?.message ?? 'Okänt fel'}`);
  }

  if (draft.ingredients.length > 0) {
    const { error: ingError } = await supabase.from('recipe_ingredients').insert(
      draft.ingredients.map((ing, idx) => ({
        recipe_id: recipeId,
        group_name: ing.group_name,
        quantity: ing.quantity,
        quantity_max: ing.quantity_max,
        unit: ing.unit,
        item: ing.item,
        note: ing.note,
        original_text: ing.original_text ?? null,
        sort_order: idx,
      }))
    );
    if (ingError) throw new Error(`Kunde inte spara ingredienser: ${ingError.message}`);
  }

  if (draft.steps.length > 0) {
    const { error: stepError } = await supabase.from('recipe_steps').insert(
      draft.steps.map((step, idx) => ({
        recipe_id: recipeId,
        step_number: idx + 1,
        instruction: step.instruction,
        duration_minutes: step.duration_minutes,
      }))
    );
    if (stepError) throw new Error(`Kunde inte spara steg: ${stepError.message}`);
  }

  const { data: fullRow } = await supabase
    .from('recipes')
    .select('*, recipe_ingredients(*), recipe_steps(*)')
    .eq('id', recipeId)
    .single();

  return mapSupabaseRow(fullRow as SupabaseRecipeRow);
}

export async function updateRecipe(
  id: string,
  draft: RecipeDraft,
  householdId?: string | null
): Promise<Recipe> {
  if (!isSupabaseConfigured || !supabase) {
    const existing = loadLocalRecipes();
    const current = existing.find((r) => r.id === id);
    const updated = draftToLocalRecipe(
      id,
      draft,
      current?.created_by ?? null,
      current?.created_at ?? new Date().toISOString()
    );
    const nextList = existing.some((r) => r.id === id)
      ? existing.map((r) => (r.id === id ? updated : r))
      : [updated, ...existing];
    saveLocalRecipes(nextList);
    return updated;
  }

  let imagePath = draft.image_path ?? null;
  let externalUrl = draft.image_url;

  if (draft.imageFile) {
    imagePath = await uploadImageToSupabase(
      draft.imageFile,
      id,
      householdId ?? null
    );
    externalUrl = null;
  } else if (!draft.image_url && !draft.image_path) {
    imagePath = null;
    externalUrl = null;
  }

  const { error: updateError } = await supabase
    .from('recipes')
    .update({
      title: draft.title.trim(),
      category: draft.category,
      tags: normalizeTags(draft.tags),
      servings: draft.servings,
      display_servings:
        typeof draft.display_servings === 'number' ? draft.display_servings : null,
      prep_minutes: draft.prep_minutes,
      cook_minutes: draft.cook_minutes,
      source_name: draft.source_name,
      source_url: draft.source_url,
      image_path: imagePath,
      external_image_url: externalUrl,
      notes: draft.notes,
      is_global: draft.is_global ?? true,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (updateError) {
    throw new Error(`Kunde inte uppdatera receptet: ${updateError.message}`);
  }

  await supabase.from('recipe_ingredients').delete().eq('recipe_id', id);
  if (draft.ingredients.length > 0) {
    const { error: ingError } = await supabase.from('recipe_ingredients').insert(
      draft.ingredients.map((ing, idx) => ({
        recipe_id: id,
        group_name: ing.group_name,
        quantity: ing.quantity,
        quantity_max: ing.quantity_max,
        unit: ing.unit,
        item: ing.item,
        note: ing.note,
        original_text: ing.original_text ?? null,
        sort_order: idx,
      }))
    );
    if (ingError) throw new Error(`Kunde inte spara ingredienser: ${ingError.message}`);
  }

  await supabase.from('recipe_steps').delete().eq('recipe_id', id);
  if (draft.steps.length > 0) {
    const { error: stepError } = await supabase.from('recipe_steps').insert(
      draft.steps.map((step, idx) => ({
        recipe_id: id,
        step_number: idx + 1,
        instruction: step.instruction,
        duration_minutes: step.duration_minutes,
      }))
    );
    if (stepError) throw new Error(`Kunde inte spara steg: ${stepError.message}`);
  }

  const { data: fullRow } = await supabase
    .from('recipes')
    .select('*, recipe_ingredients(*), recipe_steps(*)')
    .eq('id', id)
    .single();

  return mapSupabaseRow(fullRow as SupabaseRecipeRow);
}

export async function updateRecipeDisplayServings(
  id: string,
  displayServings: number | null
): Promise<void> {
  const normalized =
    displayServings === null
      ? null
      : Math.min(24, Math.max(1, Math.round(displayServings)));
  const now = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const existing = loadLocalRecipes();
    saveLocalRecipes(
      existing.map((r) =>
        r.id === id ? { ...r, display_servings: normalized, updated_at: now } : r
      )
    );
    return;
  }

  const { error } = await supabase
    .from('recipes')
    .update({ display_servings: normalized, updated_at: now })
    .eq('id', id);

  if (error) {
    throw new Error(
      `Kunde inte spara standardportioner: ${error.message}`
    );
  }
}

export async function updateRecipeGlobalFlag(
  id: string,
  isGlobal: boolean
): Promise<void> {
  const now = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const existing = loadLocalRecipes();
    saveLocalRecipes(
      existing.map((r) =>
        r.id === id ? { ...r, is_global: isGlobal, updated_at: now } : r
      )
    );
    return;
  }

  const { error } = await supabase
    .from('recipes')
    .update({ is_global: isGlobal, updated_at: now })
    .eq('id', id);

  if (error) {
    throw new Error(
      `Kunde inte uppdatera global delning: ${error.message}`
    );
  }
}

export async function setAllHouseholdRecipesGlobal(
  householdId: string,
  isGlobal: boolean
): Promise<number> {
  const now = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const existing = loadLocalRecipes();
    saveLocalRecipes(
      existing.map((r) => ({ ...r, is_global: isGlobal, updated_at: now }))
    );
    return existing.length;
  }

  const { data, error } = await supabase
    .from('recipes')
    .update({ is_global: isGlobal, updated_at: now })
    .eq('household_id', householdId)
    .select('id');

  if (error) {
    throw new Error(
      `Kunde inte uppdatera global delning för kokboken: ${error.message}`
    );
  }

  return (data ?? []).length;
}

export async function deleteRecipe(id: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    const existing = loadLocalRecipes();
    saveLocalRecipes(existing.filter((r) => r.id !== id));
    return;
  }

  const { error } = await supabase.from('recipes').delete().eq('id', id);
  if (error) {
    throw new Error(`Kunde inte ta bort receptet: ${error.message}`);
  }
}

export async function copyRecipeToHousehold(
  recipe: Recipe,
  targetHouseholdId: string,
  authorEmail: string | null
): Promise<Recipe> {
  const draft = buildCopyDraftFromRecipe(recipe);

  if (!isSupabaseConfigured || !supabase) {
    return createRecipe(
      { ...draft, image_url: recipe.image_url },
      authorEmail,
      targetHouseholdId
    );
  }

  if (recipe.image_path) {
    const newPath = `${targetHouseholdId}/${makeId()}/${Date.now()}.jpg`;
    const { error: copyErr } = await supabase.storage
      .from('recipe-images')
      .copy(recipe.image_path, newPath);
    if (!copyErr) {
      draft.image_path = newPath;
      draft.image_url = null;
    }
  }

  return createRecipe(draft, authorEmail, targetHouseholdId);
}
