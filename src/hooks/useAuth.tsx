import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getFamilyMemberByEmail,
  isAllowedEmail,
  normalizeEmail,
  type FamilyMember,
} from '@/config/family';
import { isSupabaseConfigured, supabase } from '@/services/supabase';

const LOCAL_USER_STORAGE_KEY = 'baards_local_user_v1';
const UNAUTHORIZED_MSG = 'Den här e-postadressen har inte tillgång till Baards recept.';

export interface EmailSignInResult {
  ok: boolean;
  magicLinkSent?: boolean;
  error?: string;
}

interface AuthContextValue {
  member: FamilyMember | null;
  loading: boolean;
  isLiveSupabase: boolean;
  authError: string | null;
  clearError: () => void;
  signInWithEmail: (email: string) => Promise<EmailSignInResult>;
  signInWithGoogle: () => Promise<void>;
  signInLocalDemo: (email: string) => void;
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

  const signInWithEmail = useCallback(async (rawEmail: string): Promise<EmailSignInResult> => {
    setAuthError(null);
    const email = normalizeEmail(rawEmail);

    if (!email || !email.includes('@')) {
      const msg = 'Fyll i en giltig e-postadress.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }

    if (!isAllowedEmail(email)) {
      setAuthError(UNAUTHORIZED_MSG);
      return { ok: false, error: UNAUTHORIZED_MSG };
    }

    if (!isSupabaseConfigured || !supabase) {
      const matched = getFamilyMemberByEmail(email);
      if (matched) {
        window.localStorage.setItem(LOCAL_USER_STORAGE_KEY, matched.email);
        setMember(matched);
        return { ok: true, magicLinkSent: false };
      }
      setAuthError(UNAUTHORIZED_MSG);
      return { ok: false, error: UNAUTHORIZED_MSG };
    }

    const redirectUrl = `${window.location.origin}${import.meta.env.BASE_URL}`;
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: redirectUrl,
      },
    });

    if (error) {
      const msg = error.message || 'Kunde inte skicka inloggningslänk just nu.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }

    return { ok: true, magicLinkSent: true };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (!isSupabaseConfigured || !supabase) {
      setAuthError('Koppla in Supabase i .env för att använda riktig Google-inloggning.');
      return;
    }

    const redirectUrl = `${window.location.origin}${import.meta.env.BASE_URL}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
      },
    });

    if (error) {
      setAuthError(error.message || 'Kunde inte starta Google-inloggning.');
    }
  }, []);

  const signInLocalDemo = useCallback((email: string) => {
    setAuthError(null);
    const matched = getFamilyMemberByEmail(email);
    if (!matched) {
      setAuthError(UNAUTHORIZED_MSG);
      return;
    }
    try {
      window.localStorage.setItem(LOCAL_USER_STORAGE_KEY, matched.email);
    } catch {
      // Ignorera lagringsfel
    }
    setMember(matched);
  }, []);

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
        signInWithGoogle,
        signInLocalDemo,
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
