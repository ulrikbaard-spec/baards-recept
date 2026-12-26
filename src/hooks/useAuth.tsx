import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getFamilyMemberByEmail,
  isAllowedEmail,
  normalizeEmail,
  pickAvatarColor,
  SUPABASE_FAMILY_PASSWORD,
  verifyFamilyCredentials,
  type FamilyMember,
} from '@/config/family';
import { isSupabaseConfigured, supabase } from '@/services/supabase';

const LOCAL_USER_STORAGE_KEY = 'baards_local_user_v1';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  member: FamilyMember | null;
  userId: string | null;
  isSuperAdmin: boolean;
  mustChangePassword: boolean;
  activeHouseholdId: string | null;
  loading: boolean;
  isLiveSupabase: boolean;
  authError: string | null;
  clearError: () => void;
  signInWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  refreshProfile: () => Promise<void>;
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

function buildMemberFromEmailAndName(
  email: string,
  displayName?: string | null
): FamilyMember {
  const known = getFamilyMemberByEmail(email);
  if (known) {
    const name = displayName?.trim() || known.name;
    return {
      ...known,
      name,
      initial: name.slice(0, 1).toUpperCase() || known.initial,
    };
  }
  const normalized = normalizeEmail(email);
  const fallbackName = normalized.split('@')[0] || 'Användare';
  const name = displayName?.trim() || fallbackName;
  return {
    email: normalized,
    name,
    initial: name.slice(0, 1).toUpperCase() || 'A',
    avatarBg: pickAvatarColor(normalized),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [member, setMember] = useState<FamilyMember | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [activeHouseholdId, setActiveHouseholdId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadSupabaseProfile = useCallback(
    async (
      uid: string,
      email: string,
      fallbackName?: string | null
    ): Promise<void> => {
      if (!supabase) return;
      const { data: profile } = await supabase
        .from('profiles')
        .select('display_name, is_super_admin, active_household_id, must_change_password')
        .eq('user_id', uid)
        .maybeSingle();

      const resolvedMember = buildMemberFromEmailAndName(
        email,
        (profile?.display_name as string | null | undefined) ?? fallbackName
      );
      setUserId(uid);
      setMember(resolvedMember);
      setIsSuperAdmin(Boolean(profile?.is_super_admin));
      setActiveHouseholdId((profile?.active_household_id as string | null) ?? null);
      setMustChangePassword(Boolean(profile?.must_change_password));
      setAuthError(null);
    },
    []
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      const local = readStoredLocalMember();
      setMember(local);
      setUserId(local ? `local-${local.email}` : null);
      setLoading(false);
      return;
    }

    let active = true;

    const applySession = async (
      session: {
        user?: {
          id: string;
          email?: string;
          user_metadata?: Record<string, unknown>;
        };
      } | null
    ) => {
      if (!active) return;
      const user = session?.user;
      if (!user?.id || !user.email) {
        setMember(null);
        setUserId(null);
        setIsSuperAdmin(false);
        setMustChangePassword(false);
        setActiveHouseholdId(null);
        setLoading(false);
        return;
      }

      const metaName =
        (user.user_metadata?.display_name as string | undefined) ??
        (user.user_metadata?.name as string | undefined) ??
        null;

      await loadSupabaseProfile(user.id, user.email, metaName);
      if (active) setLoading(false);
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      void applySession(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void applySession(session);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadSupabaseProfile]);

  const clearError = useCallback(() => setAuthError(null), []);

  const refreshProfile = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user?.id || !user.email) return;
    await loadSupabaseProfile(
      user.id,
      user.email,
      (user.user_metadata?.display_name as string | undefined) ?? null
    );
  }, [loadSupabaseProfile]);

  const signInWithEmail = useCallback(
    async (rawEmail: string, password: string): Promise<AuthActionResult> => {
      setAuthError(null);
      const email = normalizeEmail(rawEmail);

      if (!email || !email.includes('@')) {
        const msg = 'Fyll i en giltig e-postadress.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      if (!password) {
        const msg = 'Fyll i ditt lösenord.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      if (!isSupabaseConfigured || !supabase) {
        const check = verifyFamilyCredentials(rawEmail, password);
        if (!check.ok) {
          setAuthError(check.error);
          return { ok: false, error: check.error };
        }
        try {
          window.localStorage.setItem(LOCAL_USER_STORAGE_KEY, check.member.email);
        } catch {
          // Ignorera lagringsfel
        }
        setMember(check.member);
        setUserId(`local-${check.member.email}`);
        return { ok: true };
      }

      // 1. Försök först med personligt lösenord
      const primaryAttempt = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (!primaryAttempt.error && primaryAttempt.data.user) {
        await loadSupabaseProfile(
          primaryAttempt.data.user.id,
          primaryAttempt.data.user.email ?? email,
          (primaryAttempt.data.user.user_metadata?.display_name as string | undefined) ??
            null
        );
        return { ok: true };
      }

      // 2. Engångsövergång från delade "pom" för de 4 ursprungliga familjekontona
      if (password === 'pom' && isAllowedEmail(email)) {
        const legacyAttempt = await supabase.auth.signInWithPassword({
          email,
          password: SUPABASE_FAMILY_PASSWORD,
        });
        if (!legacyAttempt.error && legacyAttempt.data.user) {
          await loadSupabaseProfile(
            legacyAttempt.data.user.id,
            legacyAttempt.data.user.email ?? email
          );
          setMustChangePassword(true);
          return { ok: true };
        }
      }

      const msg =
        primaryAttempt.error?.message === 'Invalid login credentials'
          ? 'Fel e-postadress eller lösenord.'
          : primaryAttempt.error?.message || 'Kunde inte logga in just nu.';
      setAuthError(msg);
      return { ok: false, error: msg };
    },
    [loadSupabaseProfile]
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthActionResult> => {
      if (newPassword.length < 6) {
        return { ok: false, error: 'Lösenordet måste vara minst 6 tecken.' };
      }
      if (!isSupabaseConfigured || !supabase) {
        setMustChangePassword(false);
        return { ok: true };
      }

      const { data, error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        return {
          ok: false,
          error: error.message || 'Kunde inte uppdatera lösenordet.',
        };
      }

      const uid = data.user?.id ?? userId;
      if (uid) {
        await supabase
          .from('profiles')
          .update({
            must_change_password: false,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', uid);
      }

      setMustChangePassword(false);
      return { ok: true };
    },
    [userId]
  );

  const requestPasswordReset = useCallback(
    async (rawEmail: string): Promise<AuthActionResult> => {
      const email = normalizeEmail(rawEmail);
      if (!email || !email.includes('@')) {
        return { ok: false, error: 'Fyll i en giltig e-postadress.' };
      }
      if (!isSupabaseConfigured || !supabase) {
        return {
          ok: false,
          error: 'Återställning via e-post kräver anslutning till Supabase.',
        };
      }

      const base = import.meta.env.BASE_URL || '/';
      const redirectTo = `${window.location.origin}${base.endsWith('/') ? base : `${base}/`}aterstall-losenord`;
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo,
      });
      if (error) {
        return {
          ok: false,
          error: error.message || 'Kunde inte skicka återställningslänk.',
        };
      }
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
    setUserId(null);
    setIsSuperAdmin(false);
    setMustChangePassword(false);
    setActiveHouseholdId(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        member,
        userId,
        isSuperAdmin,
        mustChangePassword,
        activeHouseholdId,
        loading,
        isLiveSupabase: isSupabaseConfigured,
        authError,
        clearError,
        signInWithEmail,
        updatePassword,
        requestPasswordReset,
        refreshProfile,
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
