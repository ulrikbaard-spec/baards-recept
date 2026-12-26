import { normalizeItemKey, type ShoppingMergePlan } from '@/lib/shoppingMerge';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import {
  normalizeShoppingAisle,
  type ShoppingAisle,
  type ShoppingItem,
} from '@/types/shopping';

const LOCAL_SHOPPING_KEY = 'baards_shopping_items_v1';

interface ProfileRow {
  user_id: string;
  email: string;
}

interface AisleCacheRow {
  item_normalized: string;
  aisle: string;
}

interface RawShoppingRow {
  id: string;
  item: string;
  quantity: number | null;
  unit: string | null;
  aisle: string;
  checked: boolean;
  checked_by: string | null;
  added_by: string | null;
  recipe_id: string | null;
  recipe_title: string | null;
  created_at: string;
  updated_at: string;
}

function readLocalItems(): ShoppingItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_SHOPPING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ShoppingItem[];
    return Array.isArray(parsed)
      ? parsed.map((it) => ({ ...it, aisle: normalizeShoppingAisle(it.aisle) }))
      : [];
  } catch {
    return [];
  }
}

function saveLocalItems(items: ShoppingItem[]): void {
  try {
    window.localStorage.setItem(LOCAL_SHOPPING_KEY, JSON.stringify(items));
  } catch {
    // Ignorera lagringsfel
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `shop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function fetchShoppingList(
  householdId: string | null,
  householdAisles?: readonly string[]
): Promise<{
  items: ShoppingItem[];
  aisleCache: Record<string, ShoppingAisle>;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      items: readLocalItems(),
      aisleCache: {},
    };
  }
  if (!householdId) {
    return {
      items: [],
      aisleCache: {},
    };
  }

  const [itemsRes, cacheRes, profilesRes] = await Promise.all([
    supabase
      .from('shopping_items')
      .select('*')
      .eq('household_id', householdId)
      .order('created_at', { ascending: false }),
    supabase
      .from('aisle_cache')
      .select('item_normalized, aisle')
      .eq('household_id', householdId),
    supabase.from('profiles').select('user_id, email'),
  ]);

  if (itemsRes.error) {
    throw new Error(`Kunde inte hämta inköpslistan: ${itemsRes.error.message}`);
  }

  const emailByUserId = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as ProfileRow[]) {
    emailByUserId.set(p.user_id, p.email.toLowerCase());
  }

  const aisleCache: Record<string, ShoppingAisle> = {};
  for (const c of (cacheRes.data ?? []) as AisleCacheRow[]) {
    aisleCache[c.item_normalized] = normalizeShoppingAisle(
      c.aisle,
      householdAisles
    );
  }

  const items: ShoppingItem[] = ((itemsRes.data ?? []) as RawShoppingRow[]).map(
    (row) => ({
      id: row.id,
      item: row.item,
      quantity: row.quantity !== null ? Number(row.quantity) : null,
      unit: row.unit,
      aisle: normalizeShoppingAisle(row.aisle, householdAisles),
      checked: Boolean(row.checked),
      checked_by_email: row.checked_by
        ? emailByUserId.get(row.checked_by) ?? null
        : null,
      added_by_email: row.added_by
        ? emailByUserId.get(row.added_by) ?? null
        : null,
      recipe_id: row.recipe_id,
      recipe_title: row.recipe_title ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    })
  );

  return { items, aisleCache };
}

export async function applyShoppingMergeToStore(
  plan: ShoppingMergePlan,
  userEmail: string | null,
  householdId: string | null
): Promise<void> {
  const now = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalItems();
    const updateMap = new Map(plan.toUpdate.map((u) => [u.id, u]));

    const updated = existing.map((it) => {
      const patch = updateMap.get(it.id);
      if (!patch) return it;
      return {
        ...it,
        quantity: patch.quantity,
        unit: patch.unit,
        updated_at: now,
      };
    });

    const inserted: ShoppingItem[] = plan.toInsert.map((ins) => ({
      id: makeId(),
      item: ins.item,
      quantity: ins.quantity,
      unit: ins.unit,
      aisle: ins.aisle,
      checked: false,
      checked_by_email: null,
      added_by_email: userEmail?.toLowerCase() ?? null,
      recipe_id: ins.recipe_id,
      recipe_title: ins.recipe_title,
      created_at: now,
      updated_at: now,
    }));

    saveLocalItems([...inserted, ...updated]);
    return;
  }

  if (!householdId) {
    throw new Error('Ingen aktiv kokbok vald.');
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const userId = session?.user?.id ?? null;

  await Promise.all(
    plan.toUpdate.map((u) =>
      supabase!
        .from('shopping_items')
        .update({
          quantity: u.quantity,
          unit: u.unit,
          updated_at: now,
        })
        .eq('id', u.id)
    )
  );

  if (plan.toInsert.length > 0) {
    const { error } = await supabase.from('shopping_items').insert(
      plan.toInsert.map((ins) => ({
        household_id: householdId,
        item: ins.item,
        quantity: ins.quantity,
        unit: ins.unit,
        aisle: ins.aisle,
        checked: false,
        added_by: userId,
        recipe_id: ins.recipe_id,
        recipe_title: ins.recipe_title,
      }))
    );

    if (error) {
      throw new Error(`Kunde inte lägga till varor: ${error.message}`);
    }

    // Cacha nya avdelningar i bakgrunden per hushåll
    const cacheRows = Array.from(
      new Map(
        plan.toInsert.map((ins) => [
          normalizeItemKey(ins.item),
          {
            household_id: householdId,
            item_normalized: normalizeItemKey(ins.item),
            aisle: ins.aisle,
          },
        ])
      ).values()
    );
    if (cacheRows.length > 0) {
      void supabase
        .from('aisle_cache')
        .upsert(cacheRows, { onConflict: 'household_id,item_normalized' });
    }
  }
}

export async function toggleShoppingItemChecked(
  id: string,
  checked: boolean
): Promise<void> {
  const now = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const existing = readLocalItems();
    saveLocalItems(
      existing.map((it) =>
        it.id === id ? { ...it, checked, updated_at: now } : it
      )
    );
    return;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const { error } = await supabase
    .from('shopping_items')
    .update({
      checked,
      checked_by: checked ? (session?.user?.id ?? null) : null,
      updated_at: now,
    })
    .eq('id', id);

  if (error) {
    throw new Error(`Kunde inte uppdatera varan: ${error.message}`);
  }
}

export async function deleteShoppingItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return;

  if (!isSupabaseConfigured || !supabase) {
    const idSet = new Set(ids);
    const existing = readLocalItems();
    saveLocalItems(existing.filter((it) => !idSet.has(it.id)));
    return;
  }

  const { error } = await supabase
    .from('shopping_items')
    .delete()
    .in('id', ids);

  if (error) {
    throw new Error(`Kunde inte ta bort varor: ${error.message}`);
  }
}
