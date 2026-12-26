import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useHouseholds } from '@/hooks/useHouseholds';
import {
  createCollectionInStore,
  deleteCollectionInStore,
  fetchCollections,
  setRecipeCollectionMembership,
} from '@/services/collections';
import type { RecipeCollection } from '@/types/collection';

interface CollectionsContextValue {
  collections: RecipeCollection[];
  loading: boolean;
  error: string | null;
  createCollection: (name: string) => Promise<RecipeCollection>;
  deleteCollection: (id: string) => Promise<void>;
  toggleRecipeInCollection: (collectionId: string, recipeId: string) => Promise<void>;
  getCollectionsForRecipe: (recipeId: string) => RecipeCollection[];
  refresh: () => Promise<void>;
}

const CollectionsContext = createContext<CollectionsContextValue | null>(null);

export function CollectionsProvider({ children }: { children: React.ReactNode }) {
  const { member, isLiveSupabase } = useAuth();
  const { activeHouseholdId, loading: householdsLoading } = useHouseholds();
  const [collections, setCollections] = useState<RecipeCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (isLiveSupabase && householdsLoading) return;
    if (isLiveSupabase && !activeHouseholdId) {
      setCollections([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const list = await fetchCollections(activeHouseholdId);
      setCollections(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte hämta samlingar.'
      );
    } finally {
      setLoading(false);
    }
  }, [activeHouseholdId, householdsLoading, isLiveSupabase]);

  useEffect(() => {
    void refresh();
  }, [member?.email, activeHouseholdId, householdsLoading, refresh]);

  const createCollection = useCallback(
    async (name: string) => {
      const created = await createCollectionInStore(
        name,
        member?.email ?? 'ulrik@baard.se',
        activeHouseholdId
      );
      setCollections((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'sv'))
      );
      return created;
    },
    [activeHouseholdId, member?.email]
  );

  const deleteCollection = useCallback(async (id: string) => {
    setCollections((prev) => prev.filter((c) => c.id !== id));
    await deleteCollectionInStore(id);
  }, []);

  const toggleRecipeInCollection = useCallback(
    async (collectionId: string, recipeId: string) => {
      const target = collections.find((c) => c.id === collectionId);
      if (!target) return;
      const included = !target.recipeIds.includes(recipeId);

      setCollections((prev) =>
        prev.map((col) => {
          if (col.id !== collectionId) return col;
          const nextIds = included
            ? [...new Set([...col.recipeIds, recipeId])]
            : col.recipeIds.filter((rid) => rid !== recipeId);
          return { ...col, recipeIds: nextIds };
        })
      );

      try {
        await setRecipeCollectionMembership(collectionId, recipeId, included);
      } catch (err) {
        await refresh();
        throw err;
      }
    },
    [collections, refresh]
  );

  const getCollectionsForRecipe = useCallback(
    (recipeId: string) =>
      collections.filter((col) => col.recipeIds.includes(recipeId)),
    [collections]
  );

  return (
    <CollectionsContext.Provider
      value={{
        collections,
        loading,
        error,
        createCollection,
        deleteCollection,
        toggleRecipeInCollection,
        getCollectionsForRecipe,
        refresh,
      }}
    >
      {children}
    </CollectionsContext.Provider>
  );
}

export function useCollections(): CollectionsContextValue {
  const ctx = useContext(CollectionsContext);
  if (!ctx) {
    throw new Error('useCollections måste användas inuti CollectionsProvider');
  }
  return ctx;
}
