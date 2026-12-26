import { describe, expect, it } from 'vitest';
import {
  buildInviteUrl,
  buildSharedRecipeUrl,
  DEFAULT_NEW_HOUSEHOLD_AISLES,
  isInvitationActive,
  normalizeHouseholdSettings,
} from '@/lib/householdSettings';
import { classifyAisle, formatOurGroceriesText } from '@/lib/shoppingMerge';
import { normalizeShoppingAisle, resolveAisleForHousehold } from '@/types/shopping';

describe('householdSettings', () => {
  it('normalizes missing or malformed settings to safe defaults', () => {
    const normalized = normalizeHouseholdSettings(null);
    expect(normalized.shopping_aisles).toEqual([...DEFAULT_NEW_HOUSEHOLD_AISLES]);
    expect(normalized.pantry_staples.length).toBeGreaterThan(0);
    expect(normalized.ourgroceries_enabled).toBe(false);
    expect(normalized.ourgroceries_default_list).toBeUndefined();
    expect(normalized.ai_monthly_limit).toBeUndefined();
  });

  it('deduplicates aisles and lowercases pantry staples', () => {
    const normalized = normalizeHouseholdSettings({
      shopping_aisles: [' Frukt & grönt ', 'frukt & grönt', 'Mejeri', ''],
      pantry_staples: [' Salt ', 'salt', 'SOJA'],
      ourgroceries_enabled: true,
      ourgroceries_default_list: ' Handla ',
      ai_monthly_limit: 120.4,
    });
    expect(normalized.shopping_aisles).toEqual(['Frukt & grönt', 'Mejeri']);
    expect(normalized.pantry_staples).toEqual(['salt', 'soja']);
    expect(normalized.ourgroceries_enabled).toBe(true);
    expect(normalized.ourgroceries_default_list).toBe('Handla');
    expect(normalized.ai_monthly_limit).toBe(120);
  });

  it('builds clean invite URLs for both root and subpath deployments', () => {
    expect(buildInviteUrl('abc123', 'https://baards-recept.vercel.app', '/')).toBe(
      'https://baards-recept.vercel.app/bjud-in/abc123'
    );
    expect(
      buildInviteUrl(
        'tok 1',
        'https://ulrikbaard-spec.github.io/',
        '/baards-recept/'
      )
    ).toBe('https://ulrikbaard-spec.github.io/baards-recept/bjud-in/tok%201');
  });

  it('builds clean shared recipe URLs for both root and subpath deployments', () => {
    expect(
      buildSharedRecipeUrl('share123', 'https://baards-recept.vercel.app', '/')
    ).toBe('https://baards-recept.vercel.app/delat/share123');
    expect(
      buildSharedRecipeUrl(
        'tok 2',
        'https://ulrikbaard-spec.github.io/',
        '/baards-recept/'
      )
    ).toBe('https://ulrikbaard-spec.github.io/baards-recept/delat/tok%202');
  });

  it('detects active vs expired vs accepted invitations', () => {
    const now = Date.parse('2026-12-26T12:00:00Z');
    expect(
      isInvitationActive(
        { accepted_at: null, expires_at: '2026-12-27T12:00:00Z' },
        now
      )
    ).toBe(true);
    expect(
      isInvitationActive(
        { accepted_at: null, expires_at: '2026-12-25T12:00:00Z' },
        now
      )
    ).toBe(false);
    expect(
      isInvitationActive(
        {
          accepted_at: '2026-12-26T10:00:00Z',
          expires_at: '2026-12-27T12:00:00Z',
        },
        now
      )
    ).toBe(false);
  });
});

describe('per-household shopping aisles', () => {
  it('maps canonical aisles to custom household aisle names', () => {
    expect(
      resolveAisleForHousehold('7 Frukt o Grönsaker', DEFAULT_NEW_HOUSEHOLD_AISLES)
    ).toBe('Frukt & grönt');
    expect(
      resolveAisleForHousehold('9 Mejeri', DEFAULT_NEW_HOUSEHOLD_AISLES)
    ).toBe('Mejeri & ägg');
    expect(
      resolveAisleForHousehold('1 Diverse', DEFAULT_NEW_HOUSEHOLD_AISLES)
    ).toBe('Övrigt');
    expect(
      normalizeShoppingAisle('2 Kött o Pålägg', DEFAULT_NEW_HOUSEHOLD_AISLES)
    ).toBe('Kött & fisk');
  });

  it('classifies items into household aisles when supplied and keeps legacy default otherwise', () => {
    expect(classifyAisle('morötter')).toBe('7 Frukt o Grönsaker');
    expect(
      classifyAisle('morötter', undefined, DEFAULT_NEW_HOUSEHOLD_AISLES)
    ).toBe('Frukt & grönt');
    expect(
      classifyAisle('mjölk', undefined, DEFAULT_NEW_HOUSEHOLD_AISLES)
    ).toBe('Mejeri & ägg');
    expect(
      classifyAisle('toapapper', undefined, DEFAULT_NEW_HOUSEHOLD_AISLES)
    ).toBe('Övrigt');
    expect(
      classifyAisle('morötter', { morötter: 'Specialhylla' }, ['Specialhylla', 'Övrigt'])
    ).toBe('Specialhylla');
  });

  it('includes items whose aisle is missing from ordered list when formatting text', () => {
    const text = formatOurGroceriesText(
      [
        {
          id: '1',
          item: 'äpple',
          quantity: 2,
          unit: 'st',
          aisle: 'Frukt & grönt',
          checked: false,
          checked_by_email: null,
          added_by_email: null,
          recipe_id: null,
          recipe_title: null,
          created_at: '',
          updated_at: '',
        },
        {
          id: '2',
          item: 'miso',
          quantity: 1,
          unit: 'burk',
          aisle: 'Asiatiskt',
          checked: false,
          checked_by_email: null,
          added_by_email: null,
          recipe_id: null,
          recipe_title: null,
          created_at: '',
          updated_at: '',
        },
      ],
      ['Frukt & grönt']
    );
    expect(text).toBe('2 st äpple\n1 burk miso');
  });
});
