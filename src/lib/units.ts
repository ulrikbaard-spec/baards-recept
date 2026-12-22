import type { RecipeIngredient } from '@/types/recipe';
import { formatQuantity, scaleIngredient } from './scaling';

export type UnitSystem = 'metric' | 'us';

export const COMMON_UNITS = [
  'dl',
  'msk',
  'tsk',
  'krm',
  'ml',
  'l',
  'g',
  'kg',
  'st',
  'klyfta',
  'klyftor',
  'knippe',
  'burk',
  'förp',
  'cup',
  'tbsp',
  'tsp',
  'oz',
  'lb',
] as const;

export const INGREDIENT_DENSITIES_G_PER_DL: Record<string, number> = {
  vetemjöl: 60,
  mjöl: 60,
  grahamsmjöl: 60,
  rågmjöl: 55,
  strösocker: 85,
  socker: 85,
  florsocker: 60,
  farinsocker: 75,
  smör: 95,
  havregryn: 35,
  kakao: 40,
  ris: 85,
  quinoa: 80,
  salt: 120,
  honung: 140,
  sirap: 140,
  grädde: 100,
  vispgrädde: 100,
  mjölk: 100,
  vatten: 100,
  olja: 90,
  olivolja: 90,
  rapsolja: 90,
  tahini: 105,
  parmesan: 45,
  majonnäs: 95,
  'crème fraîche': 100,
};

const VOLUME_TO_ML: Record<string, number> = {
  krm: 1,
  kryddmått: 1,
  tsk: 5,
  tesked: 5,
  teskedar: 5,
  msk: 15,
  matsked: 15,
  matskedar: 15,
  ml: 1,
  milliliter: 1,
  cl: 10,
  centiliter: 10,
  dl: 100,
  deciliter: 100,
  l: 1000,
  liter: 1000,
  liters: 1000,
  tsp: 4.92892,
  teaspoon: 4.92892,
  teaspoons: 4.92892,
  tbsp: 14.7868,
  tbs: 14.7868,
  tablespoon: 14.7868,
  tablespoons: 14.7868,
  'fl oz': 29.5735,
  'fl. oz': 29.5735,
  'fluid oz': 29.5735,
  'fluid ounce': 29.5735,
  'fluid ounces': 29.5735,
  cup: 236.588,
  cups: 236.588,
  pt: 473.176,
  pint: 473.176,
  pints: 473.176,
  qt: 946.353,
  quart: 946.353,
  quarts: 946.353,
};

const WEIGHT_TO_G: Record<string, number> = {
  g: 1,
  gram: 1,
  hg: 100,
  kg: 1000,
  oz: 28.3495,
  ounce: 28.3495,
  ounces: 28.3495,
  lb: 453.592,
  lbs: 453.592,
  pound: 453.592,
  pounds: 453.592,
};

const METRIC_UNITS = new Set([
  'krm',
  'kryddmått',
  'tsk',
  'tesked',
  'teskedar',
  'msk',
  'matsked',
  'matskedar',
  'ml',
  'milliliter',
  'cl',
  'centiliter',
  'dl',
  'deciliter',
  'l',
  'liter',
  'liters',
  'g',
  'gram',
  'hg',
  'kg',
]);
const US_UNITS = new Set([
  'tsp',
  'teaspoon',
  'teaspoons',
  'tbsp',
  'tbs',
  'tablespoon',
  'tablespoons',
  'fl oz',
  'fl. oz',
  'fluid oz',
  'fluid ounce',
  'fluid ounces',
  'cup',
  'cups',
  'pt',
  'pint',
  'pints',
  'qt',
  'quart',
  'quarts',
  'oz',
  'ounce',
  'ounces',
  'lb',
  'lbs',
  'pound',
  'pounds',
]);

function normalizeUnitKey(unit: string | null | undefined): string {
  return (unit ?? '').trim().toLowerCase().replace(/\.+$/, '').replace(/\s+/g, ' ');
}

function formatMetricVolume(ml: number): { quantity: number; unit: string } {
  if (ml >= 1000) return { quantity: ml / 1000, unit: 'l' };
  if (ml >= 50) return { quantity: ml / 100, unit: 'dl' };
  if (ml >= 14.5) return { quantity: ml / 15, unit: 'msk' };
  if (ml >= 4.5) return { quantity: ml / 5, unit: 'tsk' };
  return { quantity: ml, unit: 'krm' };
}

function formatMetricWeight(grams: number): { quantity: number; unit: string } {
  if (grams >= 1000) return { quantity: grams / 1000, unit: 'kg' };
  return { quantity: grams, unit: 'g' };
}

function formatUsVolume(ml: number): { quantity: number; unit: string } {
  if (ml >= 59) {
    const cups = ml / 236.588;
    return { quantity: cups, unit: cups > 1.05 ? 'cups' : 'cup' };
  }
  if (ml >= 14.5) return { quantity: ml / 14.7868, unit: 'tbsp' };
  return { quantity: ml / 4.92892, unit: 'tsp' };
}

function formatUsWeight(grams: number): { quantity: number; unit: string } {
  if (grams >= 453.5) return { quantity: grams / 453.592, unit: 'lb' };
  return { quantity: grams / 28.3495, unit: 'oz' };
}

export function convertAmount(
  quantity: number,
  unit: string | null,
  targetSystem: UnitSystem
): { quantity: number; unit: string; approx: boolean } {
  const rawUnit = (unit ?? '').trim();
  const key = normalizeUnitKey(rawUnit);

  if (!key) {
    return { quantity, unit: '', approx: false };
  }

  if (key in VOLUME_TO_ML) {
    const ml = quantity * VOLUME_TO_ML[key];
    const converted =
      targetSystem === 'metric' ? formatMetricVolume(ml) : formatUsVolume(ml);
    const sameSystem =
      (targetSystem === 'metric' && METRIC_UNITS.has(key)) ||
      (targetSystem === 'us' && US_UNITS.has(key));
    return {
      quantity: converted.quantity,
      unit: converted.unit,
      approx: !sameSystem,
    };
  }

  if (key in WEIGHT_TO_G) {
    const grams = quantity * WEIGHT_TO_G[key];
    const converted =
      targetSystem === 'metric' ? formatMetricWeight(grams) : formatUsWeight(grams);
    const sameSystem =
      (targetSystem === 'metric' && METRIC_UNITS.has(key)) ||
      (targetSystem === 'us' && US_UNITS.has(key));
    return {
      quantity: converted.quantity,
      unit: converted.unit,
      approx: !sameSystem,
    };
  }

  // Icke-konverterbara enheter (t.ex. st, klyftor, knippe, burk) behålls som de är
  return { quantity, unit: rawUnit, approx: false };
}

export function convertVolumeToWeight(
  quantity: number,
  unit: string,
  item: string
): { quantity: number; unit: 'g'; approx: true } | null {
  const unitKey = normalizeUnitKey(unit);
  if (!(unitKey in VOLUME_TO_ML)) return null;

  const itemKey = item.trim().toLowerCase();
  let density: number | undefined = INGREDIENT_DENSITIES_G_PER_DL[itemKey];

  if (density === undefined) {
    for (const [name, gPerDl] of Object.entries(INGREDIENT_DENSITIES_G_PER_DL)) {
      if (itemKey.includes(name)) {
        density = gPerDl;
        break;
      }
    }
  }

  if (density === undefined) return null;

  const ml = quantity * VOLUME_TO_ML[unitKey];
  const dl = ml / 100;
  return {
    quantity: Math.round(dl * density),
    unit: 'g',
    approx: true,
  };
}

export function convertTemperatureInText(
  text: string,
  targetSystem: UnitSystem
): string {
  if (targetSystem === 'us') {
    return text.replace(/(\d{2,3})\s*°\s*C\b/gi, (_match, rawC) => {
      const celsius = Number(rawC);
      const fahrenheit = Math.round(((celsius * 9) / 5 + 32) / 5) * 5;
      return `${fahrenheit} °F`;
    });
  }

  return text.replace(/(\d{2,3})\s*°\s*F\b/gi, (_match, rawF) => {
    const fahrenheit = Number(rawF);
    const celsius = Math.round((((fahrenheit - 32) * 5) / 9) / 5) * 5;
    return `${celsius} °C`;
  });
}

export function formatScaledIngredient(
  ingredient: Pick<RecipeIngredient, 'quantity' | 'quantity_max' | 'unit' | 'item'>,
  originalServings: number,
  targetServings: number,
  targetSystem: UnitSystem
): { amountText: string; unitText: string; approx: boolean } {
  const scaled = scaleIngredient(ingredient, originalServings, targetServings);
  if (scaled.quantity === null) {
    return { amountText: '', unitText: '', approx: false };
  }

  const convertedMin = convertAmount(scaled.quantity, ingredient.unit, targetSystem);

  if (scaled.quantityMax !== null) {
    const convertedMax = convertAmount(
      scaled.quantityMax,
      ingredient.unit,
      targetSystem
    );
    if (convertedMin.unit === convertedMax.unit) {
      return {
        amountText: `${formatQuantity(convertedMin.quantity)}–${formatQuantity(convertedMax.quantity)}`,
        unitText: convertedMin.unit,
        approx: scaled.approx || convertedMin.approx || convertedMax.approx,
      };
    }
    return {
      amountText: `${formatQuantity(convertedMin.quantity)} ${convertedMin.unit}–${formatQuantity(convertedMax.quantity)} ${convertedMax.unit}`,
      unitText: '',
      approx: scaled.approx || convertedMin.approx || convertedMax.approx,
    };
  }

  return {
    amountText: formatQuantity(convertedMin.quantity),
    unitText: convertedMin.unit,
    approx: scaled.approx || convertedMin.approx,
  };
}
