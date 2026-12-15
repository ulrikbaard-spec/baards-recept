import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getFamilyMemberByEmail,
  isAllowedEmail,
  SUPABASE_FAMILY_PASSWORD,
  verifyFamilyCredentials,
  type FamilyMember,
} from '@/config/family';
import { isSupabaseConfigured, supabase } from '@/services/supabase';

const LOCAL_USER_STORAGE_KEY = 'baards_local_user_v1';
const UNAUTHORIZED_MSG = 'Den här e-postadressen har inte tillgång till Baards recept.';

export interface SignInResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  member: FamilyMember | null;
  loading: boolean;
  isLiveSupabase: boolean;
  authError: string | null;
  clearError: () => void;
  signInWithEmail: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredLocalMember(): FamilyMember | null {
  try {
    const email = window.localStorage.getItem(LOCAL_USER_STORAGE_KEY);
    return getFamilyMemberByEmail(email);
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [member, setMember] = useState<FamilyMember | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setMember(readStoredLocalMember());
      setLoading(false);
      return;
    }

    let active = true;

    const applySessionEmail = async (email: string | null | undefined) => {
      if (!active) return;
      if (!email) {
        setMember(null);
        setLoading(false);
        return;
      }

      if (!isAllowedEmail(email)) {
        await supabase!.auth.signOut();
        if (!active) return;
        setMember(null);
        setAuthError(UNAUTHORIZED_MSG);
        setLoading(false);
        return;
      }

      setMember(getFamilyMemberByEmail(email));
      setAuthError(null);
      setLoading(false);
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      void applySessionEmail(session?.user?.email);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void applySessionEmail(session?.user?.email);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const clearError = useCallback(() => setAuthError(null), []);

  const signInWithEmail = useCallback(
    async (rawEmail: string, password: string): Promise<SignInResult> => {
      setAuthError(null);
      const check = verifyFamilyCredentials(rawEmail, password);

      if (!check.ok) {
        setAuthError(check.error);
        return { ok: false, error: check.error };
      }

      if (!isSupabaseConfigured || !supabase) {
        try {
          window.localStorage.setItem(LOCAL_USER_STORAGE_KEY, check.member.email);
        } catch {
          // Ignorera lagringsfel
        }
        setMember(check.member);
        return { ok: true };
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: check.member.email,
        password: SUPABASE_FAMILY_PASSWORD,
      });

      if (error) {
        const msg =
          error.message === 'Invalid login credentials'
            ? 'Fel e-postadress eller lösenord i databasen.'
            : error.message || 'Kunde inte logga in just nu.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      setMember(check.member);
      return { ok: true };
    },
    []
  );

  const signOut = useCallback(async () => {
    setAuthError(null);
    try {
      window.localStorage.removeItem(LOCAL_USER_STORAGE_KEY);
    } catch {
      // Ignorera lagringsfel
    }
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    setMember(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        member,
        loading,
        isLiveSupabase: isSupabaseConfigured,
        authError,
        clearError,
        signInWithEmail,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth måste användas inuti AuthProvider');
  }
  return ctx;
}
