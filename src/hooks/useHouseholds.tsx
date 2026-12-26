import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getFamilyMemberByEmail } from '@/config/family';
import { useAuth } from '@/hooks/useAuth';
import { isInvitationActive } from '@/lib/householdSettings';
import { readPantryStaples, savePantryStaples } from '@/lib/pantry';
import {
  createHouseholdInStore,
  createHouseholdInvitationInStore,
  fetchHouseholdInvitations,
  fetchHouseholdMembers,
  fetchUserHouseholds,
  removeHouseholdMemberInStore,
  renameHouseholdInStore,
  revokeHouseholdInvitationInStore,
  setActiveHouseholdInProfile,
  updateHouseholdSettingsInStore,
} from '@/services/households';
import type {
  Household,
  HouseholdInvitation,
  HouseholdMember,
  HouseholdRole,
  HouseholdSettings,
} from '@/types/household';
import { SHOPPING_AISLES } from '@/types/shopping';

export interface MemberDisplayInfo {
  name: string;
  initial: string;
  avatarBg: string;
  email: string;
}

interface HouseholdsContextValue {
  households: Household[];
  activeHousehold: Household | null;
  activeHouseholdId: string | null;
  members: HouseholdMember[];
  invitations: HouseholdInvitation[];
  loading: boolean;
  error: string | null;
  isOwner: boolean;
  activeAisles: string[];
  activePantryStaples: string[];
  ourGroceriesEnabled: boolean;
  getMemberByEmail: (email: string | null | undefined) => MemberDisplayInfo | null;
  switchHousehold: (householdId: string) => Promise<void>;
  createHousehold: (name: string) => Promise<Household>;
  renameHousehold: (name: string) => Promise<void>;
  updateSettings: (patch: Partial<HouseholdSettings>) => Promise<void>;
  createInvitation: (params: {
    email?: string | null;
    role: HouseholdRole;
  }) => Promise<HouseholdInvitation>;
  revokeInvitation: (invitationId: string) => Promise<void>;
  removeMember: (targetUserId: string) => Promise<void>;
  leaveActiveHousehold: () => Promise<void>;
  refreshHouseholds: () => Promise<void>;
}

const HouseholdsContext = createContext<HouseholdsContextValue | null>(null);

export function HouseholdsProvider({ children }: { children: React.ReactNode }) {
  const {
    member,
    userId,
    isSuperAdmin,
    activeHouseholdId: profileActiveHouseholdId,
    isLiveSupabase,
    loading: authLoading,
  } = useAuth();

  const [households, setHouseholds] = useState<Household[]>([]);
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string | null>(
    null
  );
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [invitations, setInvitations] = useState<HouseholdInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedHouseholdId;

  const loadHouseholds = useCallback(async () => {
    if (authLoading) return;
    if (!userId || !member) {
      setHouseholds([]);
      setSelectedHouseholdId(null);
      setMembers([]);
      setInvitations([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const list = await fetchUserHouseholds(userId);
      setHouseholds(list);

      let nextActive: string | null = null;
      if (
        profileActiveHouseholdId &&
        list.some((h) => h.id === profileActiveHouseholdId)
      ) {
        nextActive = profileActiveHouseholdId;
      } else if (
        selectedRef.current &&
        list.some((h) => h.id === selectedRef.current)
      ) {
        nextActive = selectedRef.current;
      } else {
        nextActive = list[0]?.id ?? null;
      }

      setSelectedHouseholdId(nextActive);

      if (
        isLiveSupabase &&
        nextActive &&
        nextActive !== profileActiveHouseholdId
      ) {
        void setActiveHouseholdInProfile(userId, nextActive);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte hämta kokböcker.'
      );
    } finally {
      setLoading(false);
    }
  }, [authLoading, isLiveSupabase, member, profileActiveHouseholdId, userId]);

  useEffect(() => {
    void loadHouseholds();
  }, [loadHouseholds]);

  const activeHousehold = useMemo(() => {
    if (!selectedHouseholdId) return households[0] ?? null;
    return (
      households.find((h) => h.id === selectedHouseholdId) ??
      households[0] ??
      null
    );
  }, [households, selectedHouseholdId]);

  const activeHouseholdId = activeHousehold?.id ?? null;
  const isOwner = Boolean(
    activeHousehold && (activeHousehold.role === 'owner' || isSuperAdmin)
  );

  useEffect(() => {
    if (!activeHouseholdId || !activeHousehold) {
      setMembers([]);
      setInvitations([]);
      return;
    }

    // Synka lokala basvaror så hjälpfunktioner som readPantryStaples speglar aktivt hushåll
    if (Array.isArray(activeHousehold.settings.pantry_staples)) {
      savePantryStaples(activeHousehold.settings.pantry_staples);
    }

    let cancelled = false;

    const loadDetails = async () => {
      try {
        const memList = await fetchHouseholdMembers(activeHouseholdId);
        if (!cancelled) setMembers(memList);
      } catch {
        if (!cancelled) setMembers([]);
      }

      if (isLiveSupabase && isOwner) {
        try {
          const invList = await fetchHouseholdInvitations(activeHouseholdId);
          if (!cancelled) {
            setInvitations(invList.filter((inv) => isInvitationActive(inv)));
          }
        } catch {
          if (!cancelled) setInvitations([]);
        }
      } else if (!cancelled) {
        setInvitations([]);
      }
    };

    void loadDetails();
    return () => {
      cancelled = true;
    };
  }, [activeHousehold, activeHouseholdId, isLiveSupabase, isOwner]);

  const activeAisles = useMemo(() => {
    const configured = activeHousehold?.settings.shopping_aisles;
    if (configured && configured.length > 0) return configured;
    return [...SHOPPING_AISLES];
  }, [activeHousehold?.settings.shopping_aisles]);

  const activePantryStaples = useMemo(() => {
    const configured = activeHousehold?.settings.pantry_staples;
    if (Array.isArray(configured)) return configured;
    return readPantryStaples();
  }, [activeHousehold?.settings.pantry_staples]);

  const ourGroceriesEnabled = activeHousehold
    ? Boolean(activeHousehold.settings.ourgroceries_enabled)
    : true;

  const getMemberByEmail = useCallback(
    (rawEmail: string | null | undefined): MemberDisplayInfo | null => {
      if (!rawEmail) return null;
      const lower = rawEmail.trim().toLowerCase();
      if (!lower) return null;
      const found = members.find((m) => m.email.toLowerCase() === lower);
      if (found) {
        return {
          name: found.display_name,
          initial: found.initial,
          avatarBg: found.avatar_bg,
          email: found.email,
        };
      }
      const fam = getFamilyMemberByEmail(lower);
      if (fam) {
        return {
          name: fam.name,
          initial: fam.initial,
          avatarBg: fam.avatarBg,
          email: fam.email,
        };
      }
      return null;
    },
    [members]
  );

  const switchHousehold = useCallback(
    async (householdId: string) => {
      if (!households.some((h) => h.id === householdId)) return;
      setSelectedHouseholdId(householdId);
      if (isLiveSupabase && userId) {
        await setActiveHouseholdInProfile(userId, householdId);
      }
    },
    [households, isLiveSupabase, userId]
  );

  const createHousehold = useCallback(
    async (name: string): Promise<Household> => {
      const created = await createHouseholdInStore(name);
      setHouseholds((prev) => [...prev, created]);
      setSelectedHouseholdId(created.id);
      if (isLiveSupabase && userId) {
        void setActiveHouseholdInProfile(userId, created.id);
      }
      return created;
    },
    [isLiveSupabase, userId]
  );

  const renameHousehold = useCallback(
    async (name: string) => {
      if (!activeHouseholdId) return;
      const clean = name.trim();
      await renameHouseholdInStore(activeHouseholdId, clean);
      setHouseholds((prev) =>
        prev.map((h) => (h.id === activeHouseholdId ? { ...h, name: clean } : h))
      );
    },
    [activeHouseholdId]
  );

  const updateSettings = useCallback(
    async (patch: Partial<HouseholdSettings>) => {
      if (!activeHousehold) return;
      const merged: HouseholdSettings = {
        ...activeHousehold.settings,
        ...patch,
      };
      const saved = await updateHouseholdSettingsInStore(
        activeHousehold.id,
        merged
      );
      if (Array.isArray(saved.pantry_staples)) {
        savePantryStaples(saved.pantry_staples);
      }
      setHouseholds((prev) =>
        prev.map((h) =>
          h.id === activeHousehold.id ? { ...h, settings: saved } : h
        )
      );
    },
    [activeHousehold]
  );

  const createInvitation = useCallback(
    async (params: {
      email?: string | null;
      role: HouseholdRole;
    }): Promise<HouseholdInvitation> => {
      if (!activeHouseholdId) {
        throw new Error('Ingen aktiv kokbok vald.');
      }
      const created = await createHouseholdInvitationInStore({
        householdId: activeHouseholdId,
        email: params.email,
        role: params.role,
        invitedBy: userId,
      });
      setInvitations((prev) => [created, ...prev]);
      return created;
    },
    [activeHouseholdId, userId]
  );

  const revokeInvitation = useCallback(async (invitationId: string) => {
    await revokeHouseholdInvitationInStore(invitationId);
    setInvitations((prev) => prev.filter((inv) => inv.id !== invitationId));
  }, []);

  const removeMember = useCallback(
    async (targetUserId: string) => {
      if (!activeHouseholdId) return;
      await removeHouseholdMemberInStore(activeHouseholdId, targetUserId);
      setMembers((prev) => prev.filter((m) => m.user_id !== targetUserId));
    },
    [activeHouseholdId]
  );

  const leaveActiveHousehold = useCallback(async () => {
    if (!activeHouseholdId || !userId) return;
    await removeHouseholdMemberInStore(activeHouseholdId, userId);
    const remaining = households.filter((h) => h.id !== activeHouseholdId);
    setHouseholds(remaining);
    const nextId = remaining[0]?.id ?? null;
    setSelectedHouseholdId(nextId);
    if (isLiveSupabase && nextId) {
      await setActiveHouseholdInProfile(userId, nextId);
    }
  }, [activeHouseholdId, households, isLiveSupabase, userId]);

  return (
    <HouseholdsContext.Provider
      value={{
        households,
        activeHousehold,
        activeHouseholdId,
        members,
        invitations,
        loading,
        error,
        isOwner,
        activeAisles,
        activePantryStaples,
        ourGroceriesEnabled,
        getMemberByEmail,
        switchHousehold,
        createHousehold,
        renameHousehold,
        updateSettings,
        createInvitation,
        revokeInvitation,
        removeMember,
        leaveActiveHousehold,
        refreshHouseholds: loadHouseholds,
      }}
    >
      {children}
    </HouseholdsContext.Provider>
  );
}

export function useHouseholds(): HouseholdsContextValue {
  const ctx = useContext(HouseholdsContext);
  if (!ctx) {
    throw new Error('useHouseholds måste användas inuti HouseholdsProvider');
  }
  return ctx;
}
