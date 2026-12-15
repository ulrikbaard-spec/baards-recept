import { describe, expect, it } from 'vitest';
import {
  ALLOWED_MEMBERS,
  getFamilyMemberByEmail,
  isAllowedEmail,
  normalizeEmail,
} from './family';

describe('family allowlist', () => {
  it('tillåter alla fyra familjemedlemmar exakt', () => {
    expect(ALLOWED_MEMBERS).toHaveLength(4);
    expect(isAllowedEmail('ulrik@baard.se')).toBe(true);
    expect(isAllowedEmail('maria@baard.se')).toBe(true);
    expect(isAllowedEmail('oscar@baard.se')).toBe(true);
    expect(isAllowedEmail('wilma@baard.se')).toBe(true);
  });

  it('hanterar versaler och mellanslag vid e-postkontroll', () => {
    expect(normalizeEmail('  ULRIK@BAARD.SE  ')).toBe('ulrik@baard.se');
    expect(isAllowedEmail('  Maria@Baard.se ')).toBe(true);
    expect(getFamilyMemberByEmail('OSCAR@baard.se')?.name).toBe('Oscar');
  });

  it('nekar obehöriga e-postadresser och tomma värden', () => {
    expect(isAllowedEmail('test@example.com')).toBe(false);
    expect(isAllowedEmail('someone@baard.se')).toBe(false);
    expect(isAllowedEmail('ulrik@baard.com')).toBe(false);
    expect(isAllowedEmail('')).toBe(false);
    expect(isAllowedEmail(null)).toBe(false);
    expect(isAllowedEmail(undefined)).toBe(false);
    expect(getFamilyMemberByEmail('someone@baard.se')).toBeNull();
  });
});
