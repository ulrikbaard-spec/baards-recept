import { describe, expect, it } from 'vitest';
import { DEFAULT_PANTRY_STAPLES, isPantryStaple } from './pantry';

describe('pantry staples', () => {
  it('matches exact default staples and combined pantry phrases', () => {
    expect(isPantryStaple('Salt', DEFAULT_PANTRY_STAPLES)).toBe(true);
    expect(isPantryStaple('olivolja (extra virgin)', DEFAULT_PANTRY_STAPLES)).toBe(true);
    expect(isPantryStaple('Salt och svartpeppar', DEFAULT_PANTRY_STAPLES)).toBe(true);
    expect(isPantryStaple('Smör eller olja', DEFAULT_PANTRY_STAPLES)).toBe(true);
    expect(isPantryStaple('Salt efter smak', DEFAULT_PANTRY_STAPLES)).toBe(true);
  });

  it('does not falsely match non-staple ingredients or partial phrases', () => {
    expect(isPantryStaple('Kycklingfilé', DEFAULT_PANTRY_STAPLES)).toBe(false);
    expect(isPantryStaple('Salt och citron', DEFAULT_PANTRY_STAPLES)).toBe(false);
    expect(isPantryStaple('Vispgrädde', DEFAULT_PANTRY_STAPLES)).toBe(false);
    expect(isPantryStaple('Salt', ['peppar'])).toBe(false);
  });
});
