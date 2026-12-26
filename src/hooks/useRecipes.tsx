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
import { buildRecipeMetaMap, EMPTY_RECIPE_META } from '@/lib/recipeMeta';
import {
  copyRecipeToHousehold,
  createRecipe,
  deleteRecipe,
  fetchRecipes,
  setAllHouseholdRecipesGlobal,
  updateRecipe,
  updateRecipeDisplayServings,
  updateRecipeGlobalFlag,
} from '@/services/recipes';
import {
  deleteCookLogEntry,
  fetchAllRecipeState,
  logCookedToday,
  upsertUserRecipeState,
} from '@/services/recipeState';
import type {
  CookLogEntry,
  Recipe,
  RecipeDraft,
  RecipeMetaSummary,
  RecipeUserState,
} from '@/types/recipe';

interface RecipesContextValue {
  recipes: Recipe[];
  metaMap: Record<string, RecipeMetaSummary>;
  loading: boolean;
  error: string | null;
  getRecipeById: (id: string | undefined) => Recipe | undefined;
  getRecipeMeta: (recipeId: string) => RecipeMetaSummary;
  addRecipe: (draft: RecipeDraft) => Promise<Recipe>;
  editRecipe: (id: string, draft: RecipeDraft) => Promise<Recipe>;
  removeRecipe: (id: string) => Promise<void>;
  copyRecipeToOtherHousehold: (
    recipeId: string,
    targetHouseholdId: string
  ) => Promise<Recipe>;
  setRecipeRating: (recipeId: string, rating: number | null) => Promise<void>;
  setRecipeTried: (recipeId: string, tried: boolean) => Promise<void>;
  setRecipePersonalNote: (recipeId: string, note: string) => Promise<void>;
  setRecipeDisplayServings: (
    recipeId: string,
    displayServings: number | null
  ) => Promise<void>;
  setRecipeGlobal: (recipeId: string, isGlobal: boolean) => Promise<void>;
  setAllRecipesGlobal: (isGlobal: boolean) => Promise<number>;
  markCookedToday: (recipeId: string, cookedAtIso?: string) => Promise<void>;
  removeCookLog: (logId: string) => Promise<void>;
  refresh: (overrideHouseholdId?: string) => Promise<void>;
}

const RecipesContext = createContext<RecipesContextValue | null>(null);

export function RecipesProvider({ children }: { children: React.ReactNode }) {
  const { member, isLiveSupabase } = useAuth();
  const { activeHouseholdId, loading: householdsLoading } = useHouseholds();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [userStates, setUserStates] = useState<RecipeUserState[]>([]);
  const [cookLogs, setCookLogs] = useState<CookLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (overrideHouseholdId?: string) => {
    const targetHouseholdId = overrideHouseholdId ?? activeHouseholdId;
    if (isLiveSupabase && householdsLoading && !overrideHouseholdId) return;
    if (isLiveSupabase && !targetHouseholdId) {
      setRecipes([]);
      setUserStates([]);
      setCookLogs([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const list = await fetchRecipes(targetHouseholdId);
      const stateData = await fetchAllRecipeState(
        isLiveSupabase ? list.map((r) => r.id) : undefined
      );
      setRecipes(list);
      setUserStates(stateData.states);
      setCookLogs(stateData.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte hämta recept.');
    } finally {
      setLoading(false);
    }
  }, [activeHouseholdId, householdsLoading, isLiveSupabase]);

  useEffect(() => {
    void refresh();
  }, [member?.email, activeHouseholdId, householdsLoading, refresh]);

  const metaMap = useMemo(
    () => buildRecipeMetaMap(userStates, cookLogs),
    [userStates, cookLogs]
  );

  const getRecipeById = useCallback(
    (id: string | undefined) => recipes.find((r) => r.id === id),
    [recipes]
  );

  const getRecipeMeta = useCallback(
    (recipeId: string) => metaMap[recipeId] ?? EMPTY_RECIPE_META,
    [metaMap]
  );

  const addRecipe = useCallback(
    async (draft: RecipeDraft) => {
      const created = await createRecipe(
        draft,
        member?.email ?? null,
        activeHouseholdId
      );
      setRecipes((prev) => [created, ...prev]);
      return created;
    },
    [activeHouseholdId, member?.email]
  );

  const editRecipe = useCallback(
    async (id: string, draft: RecipeDraft) => {
      const updated = await updateRecipe(id, draft, activeHouseholdId);
      setRecipes((prev) => prev.map((r) => (r.id === id ? updated : r)));
      return updated;
    },
    [activeHouseholdId]
  );

  const removeRecipe = useCallback(async (id: string) => {
    await deleteRecipe(id);
    setRecipes((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const copyRecipeToOtherHousehold = useCallback(
    async (recipeId: string, targetHouseholdId: string): Promise<Recipe> => {
      const source = recipes.find((r) => r.id === recipeId);
      if (!source) {
        throw new Error('Receptet hittades inte.');
      }
      const copied = await copyRecipeToHousehold(
        source,
        targetHouseholdId,
        member?.email ?? null
      );
      if (targetHouseholdId === activeHouseholdId) {
        setRecipes((prev) => [copied, ...prev]);
      }
      return copied;
    },
    [activeHouseholdId, member?.email, recipes]
  );

  const applyUserStateUpdate = useCallback(
    async (
      recipeId: string,
      patch: Partial<Pick<RecipeUserState, 'rating' | 'tried' | 'personal_note'>>
    ) => {
      const email = member?.email.toLowerCase();
      if (!email) return;

      const current = userStates.find(
        (s) => s.recipe_id === recipeId && s.user_email.toLowerCase() === email
      );

      const nextRating =
        patch.rating !== undefined ? patch.rating : (current?.rating ?? null);
      const nextTried =
        patch.tried !== undefined ? patch.tried : (current?.tried ?? false);
      const nextNote =
        patch.personal_note !== undefined
          ? patch.personal_note
          : (current?.personal_note ?? null);

      const optimistic: RecipeUserState = {
        recipe_id: recipeId,
        user_email: email,
        rating: nextRating,
        tried: nextTried,
        personal_note: nextNote,
        updated_at: new Date().toISOString(),
      };

      setUserStates((prev) => [
        optimistic,
        ...prev.filter(
          (s) =>
            !(s.recipe_id === recipeId && s.user_email.toLowerCase() === email)
        ),
      ]);

      await upsertUserRecipeState({
        recipeId,
        userEmail: email,
        rating: nextRating,
        tried: nextTried,
        personalNote: nextNote,
      });
    },
    [member?.email, userStates]
  );

  const setRecipeRating = useCallback(
    async (recipeId: string, rating: number | null) => {
      await applyUserStateUpdate(recipeId, { rating });
    },
    [applyUserStateUpdate]
  );

  const setRecipeTried = useCallback(
    async (recipeId: string, tried: boolean) => {
      await applyUserStateUpdate(recipeId, { tried });
    },
    [applyUserStateUpdate]
  );

  const setRecipePersonalNote = useCallback(
    async (recipeId: string, note: string) => {
      const clean = note.trim() ? note : null;
      await applyUserStateUpdate(recipeId, { personal_note: clean });
    },
    [applyUserStateUpdate]
  );

  const setRecipeDisplayServings = useCallback(
    async (recipeId: string, displayServings: number | null) => {
      const normalized =
        displayServings === null || Math.round(displayServings) === 4
          ? null
          : Math.min(24, Math.max(1, Math.round(displayServings)));
      const previous = recipes;
      setRecipes((prev) =>
        prev.map((r) =>
          r.id === recipeId ? { ...r, display_servings: normalized } : r
        )
      );
      try {
        await updateRecipeDisplayServings(recipeId, normalized);
      } catch (err) {
        setRecipes(previous);
        throw err;
      }
    },
    [recipes]
  );

  const setRecipeGlobal = useCallback(
    async (recipeId: string, isGlobal: boolean) => {
      const previous = recipes;
      setRecipes((prev) =>
        prev.map((r) => (r.id === recipeId ? { ...r, is_global: isGlobal } : r))
      );
      try {
        await updateRecipeGlobalFlag(recipeId, isGlobal);
      } catch (err) {
        setRecipes(previous);
        throw err;
      }
    },
    [recipes]
  );

  const setAllRecipesGlobal = useCallback(
    async (isGlobal: boolean): Promise<number> => {
      if (isLiveSupabase && !activeHouseholdId) {
        throw new Error('Ingen aktiv kokbok vald.');
      }
      const previous = recipes;
      setRecipes((prev) => prev.map((r) => ({ ...r, is_global: isGlobal })));
      try {
        return await setAllHouseholdRecipesGlobal(
          activeHouseholdId ?? '',
          isGlobal
        );
      } catch (err) {
        setRecipes(previous);
        throw err;
      }
    },
    [activeHouseholdId, isLiveSupabase, recipes]
  );

  const markCookedToday = useCallback(
    async (recipeId: string, cookedAtIso?: string) => {
      const email = member?.email.toLowerCase();
      if (!email) return;

      const entry = await logCookedToday(recipeId, email, cookedAtIso);
      setCookLogs((prev) => [entry, ...prev]);
      await applyUserStateUpdate(recipeId, { tried: true });
    },
    [applyUserStateUpdate, member?.email]
  );

  const removeCookLog = useCallback(
    async (logId: string) => {
      const previous = cookLogs;
      setCookLogs((prev) => prev.filter((l) => l.id !== logId));
      try {
        await deleteCookLogEntry(logId);
      } catch (err) {
        setCookLogs(previous);
        throw err;
      }
    },
    [cookLogs]
  );

  return (
    <RecipesContext.Provider
      value={{
        recipes,
        metaMap,
        loading,
        error,
        getRecipeById,
        getRecipeMeta,
        addRecipe,
        editRecipe,
        removeRecipe,
        copyRecipeToOtherHousehold,
        setRecipeRating,
        setRecipeTried,
        setRecipePersonalNote,
        setRecipeDisplayServings,
        setRecipeGlobal,
        setAllRecipesGlobal,
        markCookedToday,
        removeCookLog,
        refresh,
      }}
    >
      {children}
    </RecipesContext.Provider>
  );
}

export function useRecipes(): RecipesContextValue {
  const ctx = useContext(RecipesContext);
  if (!ctx) {
    throw new Error('useRecipes måste användas inuti RecipesProvider');
  }
  return ctx;
}
