import { describe, expect, it } from 'vitest';
import { sanitizeReturnTo } from './navigation';

describe('navigation returnTo sanitization', () => {
  it('tillåter giltiga interna recept- och appsökvägar', () => {
    expect(sanitizeReturnTo('/recept/abc-123')).toBe('/recept/abc-123');
    expect(sanitizeReturnTo('/recept/abc-123?tab=ing#top')).toBe(
      '/recept/abc-123?tab=ing#top'
    );
    expect(sanitizeReturnTo('/veckomeny')).toBe('/veckomeny');
    expect(sanitizeReturnTo('/')).toBe('/');
  });

  it('blockerar externa länkar, protokollrelativa URL:er och /logga-in', () => {
    expect(sanitizeReturnTo('https://evil.example/steal')).toBe('/');
    expect(sanitizeReturnTo('//evil.example/steal')).toBe('/');
    expect(sanitizeReturnTo('/\\evil.example')).toBe('/');
    expect(sanitizeReturnTo('javascript:alert(1)')).toBe('/');
    expect(sanitizeReturnTo('/logga-in')).toBe('/');
    expect(sanitizeReturnTo('/logga-in?returnTo=/recept/1')).toBe('/');
    expect(sanitizeReturnTo('')).toBe('/');
    expect(sanitizeReturnTo(null)).toBe('/');
    expect(sanitizeReturnTo(undefined)).toBe('/');
  });
});
