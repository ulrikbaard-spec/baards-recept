export type HouseholdRole = 'owner' | 'member';

export interface HouseholdSettings {
  shopping_aisles: string[];
  pantry_staples: string[];
  ourgroceries_enabled: boolean;
  ourgroceries_default_list?: string;
  ai_monthly_limit?: number;
}

export interface Household {
  id: string;
  name: string;
  created_by: string | null;
  role: HouseholdRole;
  settings: HouseholdSettings;
  created_at: string;
  updated_at: string;
}

export interface HouseholdMember {
  household_id: string;
  user_id: string;
  email: string;
  role: HouseholdRole;
  display_name: string;
  initial: string;
  avatar_bg: string;
  joined_at: string;
}

export interface HouseholdInvitation {
  id: string;
  household_id: string;
  email: string | null;
  token: string;
  role: HouseholdRole;
  invited_by: string | null;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  created_at: string;
}
