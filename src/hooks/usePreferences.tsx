import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '@/services/supabase';

export type ThemePreference = 'light' | 'dark' | 'system';
export type UnitPreference = 'metric' | 'us';

interface PreferencesState {
  theme: ThemePreference;
  units: UnitPreference;
}

interface PreferencesContextValue extends PreferencesState {
  resolvedTheme: 'light' | 'dark';
  setTheme: (theme: ThemePreference) => void;
  setUnits: (units: UnitPreference) => void;
}

const PREFS_STORAGE_KEY = 'baards_prefs_v1';

const DEFAULT_PREFS: PreferencesState = {
  theme: 'light',
  units: 'metric',
};

function readStoredPrefs(): PreferencesState {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PreferencesState>;
    return {
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
          ? parsed.theme
          : 'light',
      units: parsed.units === 'us' ? 'us' : 'metric',
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<PreferencesState>(() => readStoredPrefs());
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(() => getSystemTheme());

  const resolvedTheme: 'light' | 'dark' =
    prefs.theme === 'system' ? systemTheme : prefs.theme;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemTheme(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignorera lagringsfel i privat läge
    }
  }, [prefs, resolvedTheme]);

  const syncToProfile = async (next: PreferencesState) => {
    if (!supabase) return;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) return;
    await supabase
      .from('profiles')
      .update({
        preferred_units: next.units,
        theme: next.theme,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', session.user.id);
  };

  const setTheme = (theme: ThemePreference) => {
    setPrefs((prev) => {
      const next = { ...prev, theme };
      void syncToProfile(next);
      return next;
    });
  };

  const setUnits = (units: UnitPreference) => {
    setPrefs((prev) => {
      const next = { ...prev, units };
      void syncToProfile(next);
      return next;
    });
  };

  return (
    <PreferencesContext.Provider
      value={{
        theme: prefs.theme,
        units: prefs.units,
        resolvedTheme,
        setTheme,
        setUnits,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences måste användas inuti PreferencesProvider');
  }
  return ctx;
}
