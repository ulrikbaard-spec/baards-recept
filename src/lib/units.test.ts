import { describe, expect, it } from 'vitest';
import {
  convertAmount,
  convertTemperatureInText,
  convertVolumeToWeight,
  formatScaledIngredient,
} from './units';
import { formatQuantity } from './scaling';

describe('unit conversion (metric & us)', () => {
  it('konverterar svenska volymmått till US', () => {
    const dlToCup = convertAmount(2.5, 'dl', 'us');
    expect(dlToCup.unit).toBe('cups');
    expect(dlToCup.approx).toBe(true);
    expect(dlToCup.quantity).toBeCloseTo(1.057, 2);

    const mskToTbsp = convertAmount(2, 'msk', 'us');
    expect(mskToTbsp.unit).toBe('tbsp');
    expect(mskToTbsp.approx).toBe(true);
    expect(formatQuantity(mskToTbsp.quantity)).toBe('2');

    const tskToTsp = convertAmount(1, 'tsk', 'us');
    expect(tskToTsp.unit).toBe('tsp');
    expect(tskToTsp.approx).toBe(true);
  });

  it('konverterar US-mått tillbaka till svenska köksmått', () => {
    const cupToDl = convertAmount(1, 'cup', 'metric');
    expect(cupToDl.unit).toBe('dl');
    expect(cupToDl.approx).toBe(true);
    expect(cupToDl.quantity).toBeCloseTo(2.37, 2);

    const ozToG = convertAmount(4, 'oz', 'metric');
    expect(ozToG.unit).toBe('g');
    expect(ozToG.approx).toBe(true);
    expect(ozToG.quantity).toBeCloseTo(113.4, 1);
  });

  it('skalar metriska mått smart inom svenska enheter', () => {
    // 0,5 dl delat på ~3 = ~15 ml -> 1 msk
    const smallDl = convertAmount(0.15, 'dl', 'metric');
    expect(smallDl).toEqual({ quantity: 1, unit: 'msk', approx: false });

    const heavyGrams = convertAmount(1200, 'g', 'metric');
    expect(heavyGrams).toEqual({ quantity: 1.2, unit: 'kg', approx: false });
  });

  it('behåller icke-konverterbara enheter oförändrade', () => {
    expect(convertAmount(3, 'klyftor', 'us')).toEqual({
      quantity: 3,
      unit: 'klyftor',
      approx: false,
    });
    expect(convertAmount(2, 'st', 'us')).toEqual({
      quantity: 2,
      unit: 'st',
      approx: false,
    });
  });

  it('slår upp volym till vikt via densitetstabell', () => {
    expect(convertVolumeToWeight(2, 'dl', 'vetemjöl')).toEqual({
      quantity: 120,
      unit: 'g',
      approx: true,
    });
    expect(convertVolumeToWeight(1, 'dl', 'okänd krydda')).toBeNull();
  });

  it('konverterar ugnstemperatur i text mellan Celsius och Fahrenheit', () => {
    expect(convertTemperatureInText('Sätt ugnen på 200 °C.', 'us')).toBe(
      'Sätt ugnen på 390 °F.'
    );
    expect(convertTemperatureInText('Grädda i 175°C i 18 min.', 'us')).toBe(
      'Grädda i 345 °F i 18 min.'
    );
    expect(convertTemperatureInText('Bake at 350 °F.', 'metric')).toBe(
      'Bake at 175 °C.'
    );
  });

  it('kombinerar skalning och enhetsbyte för receptvisning', () => {
    const scaledUs = formatScaledIngredient(
      { quantity: 100, quantity_max: null, unit: 'g', item: 'smör' },
      8,
      4,
      'us'
    );
    expect(scaledUs.unitText).toBe('oz');
    expect(scaledUs.approx).toBe(true);
    expect(scaledUs.amountText).toBe('1¾');
  });
});
