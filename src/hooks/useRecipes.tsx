import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  createRecipe,
  deleteRecipe,
  fetchRecipes,
  updateRecipe,
} from '@/services/recipes';
import type { Recipe, RecipeDraft } from '@/types/recipe';

interface RecipesContextValue {
  recipes: Recipe[];
  loading: boolean;
  error: string | null;
  getRecipeById: (id: string | undefined) => Recipe | undefined;
  addRecipe: (draft: RecipeDraft) => Promise<Recipe>;
  editRecipe: (id: string, draft: RecipeDraft) => Promise<Recipe>;
  removeRecipe: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const RecipesContext = createContext<RecipesContextValue | null>(null);

export function RecipesProvider({ children }: { children: React.ReactNode }) {
  const { member } = useAuth();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchRecipes();
      setRecipes(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte hämta recept.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [member?.email, refresh]);

  const getRecipeById = useCallback(
    (id: string | undefined) => recipes.find((r) => r.id === id),
    [recipes]
  );

  const addRecipe = useCallback(
    async (draft: RecipeDraft) => {
      const created = await createRecipe(draft, member?.email ?? null);
      setRecipes((prev) => [created, ...prev]);
      return created;
    },
    [member?.email]
  );

  const editRecipe = useCallback(async (id: string, draft: RecipeDraft) => {
    const updated = await updateRecipe(id, draft);
    setRecipes((prev) => prev.map((r) => (r.id === id ? updated : r)));
    return updated;
  }, []);

  const removeRecipe = useCallback(async (id: string) => {
    await deleteRecipe(id);
    setRecipes((prev) => prev.filter((r) => r.id !== id));
  }, []);

  return (
    <RecipesContext.Provider
      value={{
        recipes,
        loading,
        error,
        getRecipeById,
        addRecipe,
        editRecipe,
        removeRecipe,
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
