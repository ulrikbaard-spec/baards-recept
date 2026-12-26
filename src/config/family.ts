export const APP_NAME = 'Baards recept';
export const FAMILY_NAME = 'Familjen Baard';
export const FAMILY_PASSWORD = 'pom';
export const SUPABASE_FAMILY_PASSWORD = 'pom-baards-recept';

export const RECIPE_CATEGORIES = [
  'Förrätt',
  'Huvudrätt',
  'Efterrätt',
  'Snacks',
  'Frukost',
  'Bakning',
  'Godis',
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

const AVATAR_COLORS = [
  '#E6D6C7',
  '#D8E3D5',
  '#DFD8E8',
  '#F0DFD3',
  '#D6E1E8',
  '#ECE2CC',
] as const;

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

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

export type CredentialResult =
  | { ok: true; member: FamilyMember }
  | { ok: false; error: string };

export function verifyFamilyCredentials(
  rawEmail: string,
  password: string
): CredentialResult {
  const email = normalizeEmail(rawEmail);
  if (!email || !email.includes('@')) {
    return { ok: false, error: 'Fyll i en giltig e-postadress.' };
  }

  const member = getFamilyMemberByEmail(email);
  if (!member) {
    return {
      ok: false,
      error: 'Den här e-postadressen har inte tillgång till Baards recept.',
    };
  }

  if (password !== FAMILY_PASSWORD) {
    return { ok: false, error: 'Fel lösenord.' };
  }

  return { ok: true, member };
}
