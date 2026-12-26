import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { RecipeCollection } from '@/types/collection';

const LOCAL_COLLECTIONS_KEY = 'baards_collections_v1';

interface RawCollectionRow {
  id: string;
  name: string;
  created_by_email: string;
  created_at: string;
}

interface RawCollectionLinkRow {
  collection_id: string;
  recipe_id: string;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `col-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readLocalCollections(): RecipeCollection[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_COLLECTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecipeCollection[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalCollections(list: RecipeCollection[]): void {
  try {
    window.localStorage.setItem(LOCAL_COLLECTIONS_KEY, JSON.stringify(list));
  } catch {
    // Ignorera lagringsfel
  }
}

export async function fetchCollections(
  householdId: string | null
): Promise<RecipeCollection[]> {
  if (!isSupabaseConfigured || !supabase) {
    return readLocalCollections().sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  }
  if (!householdId) {
    return [];
  }

  const colsRes = await supabase
    .from('collections')
    .select('*')
    .eq('household_id', householdId)
    .order('name', { ascending: true });

  if (colsRes.error) {
    throw new Error(`Kunde inte hämta samlingar: ${colsRes.error.message}`);
  }

  const colRows = (colsRes.data ?? []) as RawCollectionRow[];
  const colIds = colRows.map((c) => c.id);
  let linksData: RawCollectionLinkRow[] = [];

  if (colIds.length > 0) {
    const linksRes = await supabase
      .from('recipe_collections')
      .select('collection_id, recipe_id')
      .in('collection_id', colIds);
    if (linksRes.error) {
      throw new Error(`Kunde inte hämta samlingskopplingar: ${linksRes.error.message}`);
    }
    linksData = (linksRes.data ?? []) as RawCollectionLinkRow[];
  }

  const recipeIdsByCol = new Map<string, string[]>();
  for (const link of linksData) {
    const existing = recipeIdsByCol.get(link.collection_id) ?? [];
    existing.push(link.recipe_id);
    recipeIdsByCol.set(link.collection_id, existing);
  }

  return colRows
    .map((row) => ({
      id: row.id,
      name: row.name,
      created_by_email: row.created_by_email,
      created_at: row.created_at,
      recipeIds: recipeIdsByCol.get(row.id) ?? [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

export async function createCollectionInStore(
  name: string,
  userEmail: string,
  householdId: string | null
): Promise<RecipeCollection> {
  const cleanName = name.trim();
  if (!cleanName) {
    throw new Error('Ange ett namn på samlingen.');
  }
  const email = userEmail.trim().toLowerCase();
  const now = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalCollections();
    const dup = existing.find(
      (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (dup) {
      throw new Error(`Samlingen ”${dup.name}” finns redan.`);
    }
    const created: RecipeCollection = {
      id: makeId(),
      name: cleanName,
      created_by_email: email,
      created_at: now,
      recipeIds: [],
    };
    saveLocalCollections([...existing, created]);
    return created;
  }

  if (!householdId) {
    throw new Error('Ingen aktiv kokbok vald.');
  }

  const { data, error } = await supabase
    .from('collections')
    .insert({
      household_id: householdId,
      name: cleanName,
      created_by_email: email,
    })
    .select('*')
    .single();

  if (error || !data) {
    if (error?.code === '23505') {
      throw new Error(`Samlingen ”${cleanName}” finns redan.`);
    }
    throw new Error(`Kunde inte skapa samling: ${error?.message ?? 'Okänt fel'}`);
  }

  const row = data as RawCollectionRow;
  return {
    id: row.id,
    name: row.name,
    created_by_email: row.created_by_email,
    created_at: row.created_at,
    recipeIds: [],
  };
}

export async function deleteCollectionInStore(id: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    saveLocalCollections(readLocalCollections().filter((c) => c.id !== id));
    return;
  }

  const { error } = await supabase.from('collections').delete().eq('id', id);
  if (error) {
    throw new Error(`Kunde inte ta bort samlingen: ${error.message}`);
  }
}

export async function setRecipeCollectionMembership(
  collectionId: string,
  recipeId: string,
  included: boolean
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalCollections();
    saveLocalCollections(
      existing.map((col) => {
        if (col.id !== collectionId) return col;
        const set = new Set(col.recipeIds);
        if (included) set.add(recipeId);
        else set.delete(recipeId);
        return { ...col, recipeIds: [...set] };
      })
    );
    return;
  }

  if (included) {
    const { error } = await supabase.from('recipe_collections').upsert(
      { collection_id: collectionId, recipe_id: recipeId },
      { onConflict: 'collection_id,recipe_id' }
    );
    if (error) {
      throw new Error(`Kunde inte lägga till i samlingen: ${error.message}`);
    }
  } else {
    const { error } = await supabase
      .from('recipe_collections')
      .delete()
      .eq('collection_id', collectionId)
      .eq('recipe_id', recipeId);
    if (error) {
      throw new Error(`Kunde inte ta bort från samlingen: ${error.message}`);
    }
  }
}
