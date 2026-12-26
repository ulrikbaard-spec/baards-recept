import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useHouseholds } from '@/hooks/useHouseholds';
import { parseIngredientLine } from '@/lib/recipeParser';
import { scaleIngredient } from '@/lib/scaling';
import { planShoppingMerge } from '@/lib/shoppingMerge';
import {
  applyShoppingMergeToStore,
  deleteShoppingItems,
  fetchShoppingList,
  toggleShoppingItemChecked,
} from '@/services/shoppingList';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { Recipe } from '@/types/recipe';
import type {
  NewShoppingItemInput,
  ShoppingAisle,
  ShoppingItem,
} from '@/types/shopping';

export type RealtimeStatus = 'connected' | 'connecting' | 'local';

interface ShoppingListContextValue {
  items: ShoppingItem[];
  uncheckedCount: number;
  loading: boolean;
  error: string | null;
  realtimeStatus: RealtimeStatus;
  addQuickItem: (rawText: string) => Promise<void>;
  addRecipeIngredients: (recipe: Recipe, servings: number) => Promise<number>;
  addSelectedShoppingInputs: (inputs: NewShoppingItemInput[]) => Promise<number>;
  addMultipleRecipesIngredients: (
    itemsToAdd: Array<{ recipe: Recipe; servings: number }>
  ) => Promise<{ itemCount: number; recipeCount: number }>;
  toggleItem: (id: string) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  removeShoppingItemsByIds: (ids: string[]) => Promise<void>;
  clearChecked: () => Promise<void>;
  removeRecipeFromList: (recipeId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const ShoppingListContext = createContext<ShoppingListContextValue | null>(null);

export function ShoppingListProvider({ children }: { children: React.ReactNode }) {
  const { member, isLiveSupabase } = useAuth();
  const {
    activeHouseholdId,
    activeAisles,
    loading: householdsLoading,
  } = useHouseholds();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [aisleCache, setAisleCache] = useState<Record<string, ShoppingAisle>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(
    isSupabaseConfigured ? 'connecting' : 'local'
  );

  const loadData = useCallback(
    async (silent = false) => {
      if (isLiveSupabase && householdsLoading) return;
      if (isLiveSupabase && !activeHouseholdId) {
        setItems([]);
        setAisleCache({});
        setError(null);
        if (!silent) setLoading(false);
        return;
      }

      if (!silent) setLoading(true);
      setError(null);
      try {
        const data = await fetchShoppingList(activeHouseholdId, activeAisles);
        setItems(data.items);
        setAisleCache(data.aisleCache);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Kunde inte hämta inköpslistan.'
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [activeAisles, activeHouseholdId, householdsLoading, isLiveSupabase]
  );

  useEffect(() => {
    void loadData(false);
  }, [member?.email, activeHouseholdId, householdsLoading, loadData]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !member || !activeHouseholdId) {
      setRealtimeStatus('local');
      return;
    }

    setRealtimeStatus('connecting');
    const channel = supabase
      .channel(`baards-shopping-realtime-${activeHouseholdId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shopping_items',
          filter: `household_id=eq.${activeHouseholdId}`,
        },
        () => {
          void loadData(true);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('connecting');
        }
      });

    return () => {
      void supabase!.removeChannel(channel);
    };
  }, [activeHouseholdId, loadData, member]);

  const uncheckedCount = useMemo(
    () => items.filter((it) => !it.checked).length,
    [items]
  );

  const addQuickItem = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;
      const parsed = parseIngredientLine(trimmed);
      const input: NewShoppingItemInput = {
        item: parsed.item || trimmed,
        quantity: parsed.quantity,
        unit: parsed.unit,
      };
      const plan = planShoppingMerge(items, [input], aisleCache, activeAisles);
      await applyShoppingMergeToStore(
        plan,
        member?.email ?? null,
        activeHouseholdId
      );
      await loadData(true);
    },
    [activeAisles, activeHouseholdId, aisleCache, items, loadData, member?.email]
  );

  const addSelectedShoppingInputs = useCallback(
    async (inputs: NewShoppingItemInput[]): Promise<number> => {
      if (inputs.length === 0) return 0;
      const plan = planShoppingMerge(items, inputs, aisleCache, activeAisles);
      await applyShoppingMergeToStore(
        plan,
        member?.email ?? null,
        activeHouseholdId
      );
      await loadData(true);
      return inputs.length;
    },
    [activeAisles, activeHouseholdId, aisleCache, items, loadData, member?.email]
  );

  const addRecipeIngredients = useCallback(
    async (recipe: Recipe, servings: number): Promise<number> => {
      const incoming: NewShoppingItemInput[] = recipe.ingredients.map((ing) => {
        const scaled = scaleIngredient(ing, recipe.servings, servings);
        return {
          item: ing.item,
          quantity: scaled.quantity,
          unit: ing.unit,
          recipe_id: recipe.id,
          recipe_title: recipe.title,
        };
      });

      return addSelectedShoppingInputs(incoming);
    },
    [addSelectedShoppingInputs]
  );

  const addMultipleRecipesIngredients = useCallback(
    async (
      itemsToAdd: Array<{ recipe: Recipe; servings: number }>
    ): Promise<{ itemCount: number; recipeCount: number }> => {
      const incoming: NewShoppingItemInput[] = [];
      let recipeCount = 0;

      for (const { recipe, servings } of itemsToAdd) {
        recipeCount += 1;
        for (const ing of recipe.ingredients) {
          const scaled = scaleIngredient(ing, recipe.servings, servings);
          incoming.push({
            item: ing.item,
            quantity: scaled.quantity,
            unit: ing.unit,
            recipe_id: recipe.id,
            recipe_title: recipe.title,
          });
        }
      }

      if (incoming.length === 0) {
        return { itemCount: 0, recipeCount };
      }

      const plan = planShoppingMerge(items, incoming, aisleCache, activeAisles);
      await applyShoppingMergeToStore(
        plan,
        member?.email ?? null,
        activeHouseholdId
      );
      await loadData(true);
      return { itemCount: incoming.length, recipeCount };
    },
    [activeAisles, activeHouseholdId, aisleCache, items, loadData, member?.email]
  );

  const toggleItem = useCallback(
    async (id: string) => {
      const current = items.find((it) => it.id === id);
      if (!current) return;
      const nextChecked = !current.checked;

      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                checked: nextChecked,
                checked_by_email: nextChecked
                  ? (member?.email.toLowerCase() ?? null)
                  : null,
              }
            : it
        )
      );

      try {
        await toggleShoppingItemChecked(id, nextChecked);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Kunde inte bocka av varan.'
        );
        await loadData(true);
      }
    },
    [items, loadData, member?.email]
  );

  const removeItem = useCallback(
    async (id: string) => {
      setItems((prev) => prev.filter((it) => it.id !== id));
      await deleteShoppingItems([id]);
    },
    []
  );

  const removeShoppingItemsByIds = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setItems((prev) => prev.filter((it) => !idSet.has(it.id)));
    await deleteShoppingItems(ids);
  }, []);

  const clearChecked = useCallback(async () => {
    const checkedIds = items.filter((it) => it.checked).map((it) => it.id);
    if (checkedIds.length === 0) return;
    setItems((prev) => prev.filter((it) => !it.checked));
    await deleteShoppingItems(checkedIds);
  }, [items]);

  const removeRecipeFromList = useCallback(
    async (recipeId: string) => {
      const matchingIds = items
        .filter((it) => !it.checked && it.recipe_id === recipeId)
        .map((it) => it.id);
      if (matchingIds.length === 0) return;
      const idSet = new Set(matchingIds);
      setItems((prev) => prev.filter((it) => !idSet.has(it.id)));
      await deleteShoppingItems(matchingIds);
    },
    [items]
  );

  const refresh = useCallback(() => loadData(false), [loadData]);

  return (
    <ShoppingListContext.Provider
      value={{
        items,
        uncheckedCount,
        loading,
        error,
        realtimeStatus,
        addQuickItem,
        addRecipeIngredients,
        addSelectedShoppingInputs,
        addMultipleRecipesIngredients,
        toggleItem,
        removeItem,
        removeShoppingItemsByIds,
        clearChecked,
        removeRecipeFromList,
        refresh,
      }}
    >
      {children}
    </ShoppingListContext.Provider>
  );
}

export function useShoppingList(): ShoppingListContextValue {
  const ctx = useContext(ShoppingListContext);
  if (!ctx) {
    throw new Error(
      'useShoppingList måste användas inuti ShoppingListProvider'
    );
  }
  return ctx;
}
