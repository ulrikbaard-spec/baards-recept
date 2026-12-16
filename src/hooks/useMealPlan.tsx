import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useAuth } from '@/hooks/useAuth';
import type { RealtimeStatus } from '@/hooks/useShoppingList';
import { getMondayOfWeek, shiftWeek } from '@/lib/mealPlan';
import {
  clearWeekMealEntries,
  deleteMealPlanEntry,
  fetchWeekMealData,
  insertMealPlanEntry,
  toggleMealWishInStore,
  updateMealPlanEntryServings,
} from '@/services/mealPlan';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type {
  MealPlanEntry,
  MealWish,
  NewMealPlanEntryInput,
} from '@/types/mealPlan';

interface MealPlanContextValue {
  weekStart: string;
  entries: MealPlanEntry[];
  wishes: MealWish[];
  loading: boolean;
  error: string | null;
  realtimeStatus: RealtimeStatus;
  setWeekStart: (weekStart: string) => void;
  goToPrevWeek: () => void;
  goToNextWeek: () => void;
  goToCurrentWeek: () => void;
  addEntry: (input: Omit<NewMealPlanEntryInput, 'week_start'> & { week_start?: string }) => Promise<MealPlanEntry>;
  updateServings: (id: string, servings: number) => Promise<void>;
  removeEntry: (id: string) => Promise<void>;
  clearCurrentWeek: () => Promise<void>;
  toggleWish: (recipeId: string, targetWeekStart?: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const MealPlanContext = createContext<MealPlanContextValue | null>(null);

export function MealPlanProvider({ children }: { children: React.ReactNode }) {
  const { member } = useAuth();
  const [weekStart, setWeekStart] = useState<string>(() => getMondayOfWeek());
  const [entries, setEntries] = useState<MealPlanEntry[]>([]);
  const [wishes, setWishes] = useState<MealWish[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(
    isSupabaseConfigured ? 'connecting' : 'local'
  );

  const activeWeekRef = useRef(weekStart);
  activeWeekRef.current = weekStart;

  const loadWeek = useCallback(async (targetWeek: string, silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await fetchWeekMealData(targetWeek);
      if (activeWeekRef.current === targetWeek) {
        setEntries(data.entries);
        setWishes(data.wishes);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte hämta veckomenyn.'
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWeek(weekStart, false);
  }, [weekStart, member?.email, loadWeek]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !member) {
      setRealtimeStatus('local');
      return;
    }

    setRealtimeStatus('connecting');
    const channel = supabase
      .channel('baards-meal-plan-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'meal_plan_entries' },
        () => {
          void loadWeek(activeWeekRef.current, true);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'meal_wishes' },
        () => {
          void loadWeek(activeWeekRef.current, true);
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
  }, [loadWeek, member]);

  const goToPrevWeek = useCallback(() => {
    setWeekStart((prev) => shiftWeek(prev, -1));
  }, []);

  const goToNextWeek = useCallback(() => {
    setWeekStart((prev) => shiftWeek(prev, 1));
  }, []);

  const goToCurrentWeek = useCallback(() => {
    setWeekStart(getMondayOfWeek());
  }, []);

  const addEntry = useCallback(
    async (
      input: Omit<NewMealPlanEntryInput, 'week_start'> & { week_start?: string }
    ): Promise<MealPlanEntry> => {
      const targetWeek = input.week_start ?? activeWeekRef.current;
      const email = member?.email ?? 'ulrik@baard.se';
      const created = await insertMealPlanEntry(
        {
          ...input,
          week_start: targetWeek,
        },
        email
      );
      if (targetWeek === activeWeekRef.current) {
        setEntries((prev) => [...prev, created]);
      }
      return created;
    },
    [member?.email]
  );

  const updateServings = useCallback(
    async (id: string, servings: number) => {
      const clamped = Math.min(20, Math.max(1, Math.round(servings)));
      setEntries((prev) =>
        prev.map((e) => (e.id === id ? { ...e, servings: clamped } : e))
      );
      try {
        await updateMealPlanEntryServings(id, clamped);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Kunde inte ändra portioner.'
        );
        await loadWeek(activeWeekRef.current, true);
      }
    },
    [loadWeek]
  );

  const removeEntry = useCallback(
    async (id: string) => {
      setEntries((prev) => prev.filter((e) => e.id !== id));
      try {
        await deleteMealPlanEntry(id);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Kunde inte ta bort.');
        await loadWeek(activeWeekRef.current, true);
      }
    },
    [loadWeek]
  );

  const clearCurrentWeek = useCallback(async () => {
    const target = activeWeekRef.current;
    setEntries([]);
    try {
      await clearWeekMealEntries(target);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte rensa veckan.'
      );
      await loadWeek(target, true);
    }
  }, [loadWeek]);

  const toggleWish = useCallback(
    async (recipeId: string, targetWeekStart?: string) => {
      const email = member?.email.toLowerCase();
      if (!email) return;

      const targetWeek = targetWeekStart ?? activeWeekRef.current;
      const currentlyWished = wishes.some(
        (w) =>
          w.week_start === targetWeek &&
          w.recipe_id === recipeId &&
          w.user_email.toLowerCase() === email
      );

      if (targetWeek === activeWeekRef.current) {
        if (currentlyWished) {
          setWishes((prev) =>
            prev.filter(
              (w) =>
                !(
                  w.recipe_id === recipeId &&
                  w.user_email.toLowerCase() === email
                )
            )
          );
        } else {
          setWishes((prev) => [
            ...prev,
            {
              id: `temp-${Date.now()}`,
              week_start: targetWeek,
              recipe_id: recipeId,
              user_email: email,
              created_at: new Date().toISOString(),
            },
          ]);
        }
      }

      try {
        await toggleMealWishInStore(targetWeek, recipeId, email, currentlyWished);
        if (targetWeek === activeWeekRef.current) {
          await loadWeek(targetWeek, true);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Kunde inte uppdatera önskelistan.'
        );
        await loadWeek(activeWeekRef.current, true);
      }
    },
    [loadWeek, member?.email, wishes]
  );

  const refresh = useCallback(
    () => loadWeek(activeWeekRef.current, false),
    [loadWeek]
  );

  return (
    <MealPlanContext.Provider
      value={{
        weekStart,
        entries,
        wishes,
        loading,
        error,
        realtimeStatus,
        setWeekStart,
        goToPrevWeek,
        goToNextWeek,
        goToCurrentWeek,
        addEntry,
        updateServings,
        removeEntry,
        clearCurrentWeek,
        toggleWish,
        refresh,
      }}
    >
      {children}
    </MealPlanContext.Provider>
  );
}

export function useMealPlan(): MealPlanContextValue {
  const ctx = useContext(MealPlanContext);
  if (!ctx) {
    throw new Error('useMealPlan måste användas inuti MealPlanProvider');
  }
  return ctx;
}
