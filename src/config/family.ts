export const APP_NAME = 'Baards recept';
export const FAMILY_NAME = 'Familjen Baard';

export const RECIPE_CATEGORIES = [
  'Förrätt',
  'Huvudrätt',
  'Efterrätt',
  'Snacks',
  'Frukost',
  'Bakning',
  'Dryck',
  'Tillbehör',
] as const;

export type RecipeCategory = (typeof RECIPE_CATEGORIES)[number];

export interface FamilyMember {
  email: string;
  name: string;
  initial: string;
  avatarBg: string;
}

/**
 * Enda användarna som har tillgång till Baards recept.
 * Ändringar här ska alltid speglas i allowed_users-tabellen i Supabase.
 */
export const ALLOWED_MEMBERS: readonly FamilyMember[] = [
  { email: 'ulrik@baard.se', name: 'Ulrik', initial: 'U', avatarBg: '#E6D6C7' },
  { email: 'maria@baard.se', name: 'Maria', initial: 'M', avatarBg: '#D8E3D5' },
  { email: 'oscar@baard.se', name: 'Oscar', initial: 'O', avatarBg: '#DFD8E8' },
  { email: 'wilma@baard.se', name: 'Wilma', initial: 'W', avatarBg: '#F0DFD3' },
] as const;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = normalizeEmail(email);
  return ALLOWED_MEMBERS.some((member) => member.email === normalized);
}

export function getFamilyMemberByEmail(
  email: string | null | undefined
): FamilyMember | null {
  if (!email) return null;
  const normalized = normalizeEmail(email);
  return ALLOWED_MEMBERS.find((member) => member.email === normalized) ?? null;
}
