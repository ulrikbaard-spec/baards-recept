import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DISPLAY_SERVINGS,
  formatEditableQuantity,
  formatQuantity,
  getDefaultDisplayServings,
  isEggItem,
  parseQuantityInput,
  scaleIngredient,
} from './scaling';

describe('portion scaling', () => {
  it('skalar vanliga mängder linjärt', () => {
    const doubled = scaleIngredient(
      { quantity: 2.5, quantity_max: null, unit: 'dl', item: 'strösocker' },
      4,
      8
    );
    expect(doubled).toEqual({ quantity: 5, quantityMax: null, approx: false });

    const halved = scaleIngredient(
      { quantity: 3, quantity_max: null, unit: 'dl', item: 'grädde' },
      4,
      2
    );
    expect(halved).toEqual({ quantity: 1.5, quantityMax: null, approx: false });
  });

  it('skalar aldrig ingredienser utan mängd', () => {
    const noQty = scaleIngredient(
      { quantity: null, quantity_max: null, unit: null, item: 'Salt efter smak' },
      4,
      8
    );
    expect(noQty).toEqual({ quantity: null, quantityMax: null, approx: false });
  });

  it('skalar intervall korrekt', () => {
    const scaled = scaleIngredient(
      { quantity: 2, quantity_max: 3, unit: 'klyftor', item: 'vitlök' },
      4,
      6
    );
    expect(scaled).toEqual({ quantity: 3, quantityMax: 4.5, approx: false });
    expect(formatQuantity(scaled.quantity!)).toBe('3');
    expect(formatQuantity(scaled.quantityMax!)).toBe('4½');
  });

  it('avrundar ägg till närmaste halvt med approx-markering vid behov', () => {
    expect(isEggItem('ägg')).toBe(true);
    expect(isEggItem('Äggulor')).toBe(true);
    expect(isEggItem('vetemjöl')).toBe(false);

    // 2 ägg för 4 port -> 3 port = 1.5 ägg (exakt)
    expect(
      scaleIngredient({ quantity: 2, quantity_max: null, unit: 'st', item: 'ägg' }, 4, 3)
    ).toEqual({ quantity: 1.5, quantityMax: null, approx: false });

    // 2 ägg för 8 port -> 3 port = 0.75 -> avrundas till 1 (approx: true)
    expect(
      scaleIngredient({ quantity: 2, quantity_max: null, unit: 'st', item: 'ägg' }, 8, 3)
    ).toEqual({ quantity: 1, quantityMax: null, approx: true });
  });

  it('formaterar bråkdelar snyggt på svenska', () => {
    expect(formatQuantity(0.5)).toBe('½');
    expect(formatQuantity(1.25)).toBe('1¼');
    expect(formatQuantity(1 / 3)).toBe('⅓');
    expect(formatQuantity(2 + 2 / 3)).toBe('2⅔');
    expect(formatQuantity(0.75)).toBe('¾');
    expect(formatQuantity(1.2)).toBe('1,2');
    expect(formatQuantity(400)).toBe('400');
  });

  it('tolkar och formaterar inmattade mängder och intervall', () => {
    expect(parseQuantityInput('')).toEqual({ quantity: null, quantity_max: null });
    expect(parseQuantityInput('1,5')).toEqual({ quantity: 1.5, quantity_max: null });
    expect(parseQuantityInput('½')).toEqual({ quantity: 0.5, quantity_max: null });
    expect(parseQuantityInput('2–3')).toEqual({ quantity: 2, quantity_max: 3 });
    expect(parseQuantityInput('2-4')).toEqual({ quantity: 2, quantity_max: 4 });
    expect(formatEditableQuantity(2, 3)).toBe('2–3');
    expect(formatEditableQuantity(1.5, null)).toBe('1,5');
  });

  it('returnerar 4 som standard om display_servings saknas eller är ogiltigt', () => {
    expect(DEFAULT_DISPLAY_SERVINGS).toBe(4);
    expect(getDefaultDisplayServings(null)).toBe(4);
    expect(getDefaultDisplayServings(undefined)).toBe(4);
    expect(getDefaultDisplayServings(0)).toBe(4);
    expect(getDefaultDisplayServings(Number.NaN)).toBe(4);
    expect(getDefaultDisplayServings(12)).toBe(12);
    expect(getDefaultDisplayServings(1)).toBe(1);
    expect(getDefaultDisplayServings(30)).toBe(24);
  });
});
