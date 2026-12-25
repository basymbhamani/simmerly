import { formatScaledAmount } from './categorizer';

export type UnitSystem = 'original' | 'us' | 'metric' | 'grams';

export interface ConvertedMeasurement {
  amount: number | null;
  amountText: string;
  unit: string;
  converted: boolean;
}

// Grams per 1 US cup for common dry, creamy, thick & solid cooking/baking ingredients
const DENSITY_G_PER_CUP: [RegExp, number][] = [
  [/greek yogurt|skyr|labneh/i, 245],
  [/\byogurt\b|yoghurt/i, 245],
  [/sour cream|creme fraiche|crème fraîche/i, 230],
  [/cream cheese/i, 232],
  [/mascarpone/i, 225],
  [/ricotta/i, 246],
  [/cottage cheese/i, 226],
  [/mayonnaise|\bmayo\b|aioli/i, 220],
  [/tomato paste/i, 262],
  [/marinara|tomato sauce|salsa|passata/i, 250],
  [/pesto/i, 230],
  [/hummus|guacamole/i, 245],
  [/applesauce|pumpkin puree|purée|puree/i, 245],
  [/condensed milk/i, 306],
  [/gochujang|miso|chili paste|curry paste/i, 270],
  [/powdered sugar|confectioners|icing sugar/i, 120],
  [/brown sugar/i, 220],
  [/granulated|white sugar|cane sugar|\bsugar\b/i, 200],
  [/all[- ]purpose flour|bread flour|cake flour|whole wheat flour|almond flour|oat flour|\bflour\b/i, 120],
  [/protein powder|whey/i, 120],
  [/butter|ghee|margarine/i, 227],
  [/cocoa powder|\bcocoa\b/i, 85],
  [/oats|oatmeal/i, 90],
  [/jasmine rice|basmati rice|white rice|brown rice|\brice\b/i, 185],
  [/quinoa|couscous/i, 170],
  [/pasta|macaroni|rigatoni|penne|fusilli/i, 105],
  [/parmesan|parmigiano|mozzarella|cheddar|feta|gouda|gruyere|grated cheese|shredded cheese|\bcheese\b/i, 100],
  [/chocolate chip|chopped chocolate|dark chocolate|white chocolate/i, 170],
  [/honey|maple syrup|molasses|corn syrup|agave/i, 340],
  [/peanut butter|almond butter|cashew butter|nutella|tahini|biscoff/i, 258],
  [/breadcrumb|panko/i, 108],
  [/cornstarch|arrowroot|baking powder|baking soda|yeast/i, 192],
  [/flaky sea salt|kosher salt|sea salt|\bsalt\b/i, 288],
  [/chia|flax|sesame|hemp/i, 160],
  [/almond|walnut|pecan|cashew|pistachio|peanut|hazelnut|macadamia/i, 125],
  [/chickpea|black bean|kidney bean|lentil|edamame|\bbeans?\b/i, 180],
  [/strawberr|blueberr|raspberr|blackberr|cherr|mango|pineapple|peach|apple|banana/i, 150],
  [/onion|shallot|garlic|carrot|celery|pepper|tomato|cucumber|avocado|zucchini|mushroom|broccoli|corn/i, 150],
  [/chicken|beef|pork|turkey|salmon|shrimp|tuna|tofu/i, 140],
  [/basil|cilantro|parsley|chive|mint|spinach|kale|arugula|dill/i, 40],
  [/paprika|cumin|cinnamon|nutmeg|oregano|thyme|turmeric|garam masala|chili powder|garlic powder|onion powder/i, 120],
];

// Liquid densities (grams per 1 US cup) used when "All Grams" mode is selected
const LIQUID_DENSITY_G_PER_CUP: [RegExp, number][] = [
  [/olive oil|vegetable oil|canola oil|avocado oil|sesame oil|coconut oil|\boil\b/i, 216],
  [/heavy cream|whipping cream|half and half|\bcream\b/i, 238],
  [/whole milk|oat milk|almond milk|coconut milk|buttermilk|\bmilk\b/i, 244],
  [/soy sauce|tamari|fish sauce|worcestershire|teriyaki/i, 260],
  [/vinegar|lemon juice|lime juice|orange juice|\bjuice\b/i, 244],
  [/broth|stock|water|coffee|espresso|wine|tea/i, 237],
];

function findLiquidDensityGramsPerCup(ingredientName: string): number {
  for (const [pattern, grams] of LIQUID_DENSITY_G_PER_CUP) {
    if (pattern.test(ingredientName)) return grams;
  }
  return 237; // Water baseline (1 ml ≈ 1 g)
}

type CanonicalUnit =
  | 'cup'
  | 'tbsp'
  | 'tsp'
  | 'fl_oz'
  | 'pint'
  | 'quart'
  | 'gallon'
  | 'oz'
  | 'lb'
  | 'stick'
  | 'g'
  | 'kg'
  | 'ml'
  | 'l';

const UNIT_ALIASES: Record<string, CanonicalUnit> = {
  cup: 'cup',
  cups: 'cup',
  c: 'cup',
  tbsp: 'tbsp',
  tbsps: 'tbsp',
  tbs: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tsp: 'tsp',
  tsps: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  'fl oz': 'fl_oz',
  'fl. oz': 'fl_oz',
  'fluid ounce': 'fl_oz',
  'fluid ounces': 'fl_oz',
  pint: 'pint',
  pints: 'pint',
  pt: 'pint',
  quart: 'quart',
  quarts: 'quart',
  qt: 'quart',
  gallon: 'gallon',
  gallons: 'gallon',
  gal: 'gallon',
  oz: 'oz',
  ounce: 'oz',
  ounces: 'oz',
  lb: 'lb',
  lbs: 'lb',
  pound: 'lb',
  pounds: 'lb',
  stick: 'stick',
  sticks: 'stick',
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  millilitre: 'ml',
  millilitres: 'ml',
  l: 'l',
  liter: 'l',
  liters: 'l',
  litre: 'l',
  litres: 'l',
};

const US_VOLUME_TO_ML: Partial<Record<CanonicalUnit, number>> = {
  tsp: 4.929,
  tbsp: 14.787,
  fl_oz: 29.574,
  cup: 236.588,
  pint: 473.176,
  quart: 946.353,
  gallon: 3785.41,
};

function findDensityGramsPerCup(ingredientName: string): number | null {
  for (const [pattern, grams] of DENSITY_G_PER_CUP) {
    if (pattern.test(ingredientName)) return grams;
  }
  return null;
}

function roundMetricNumber(value: number): number {
  if (value >= 100) return Math.round(value / 5) * 5;
  if (value >= 10) return Math.round(value);
  return Math.round(value * 10) / 10;
}

function formatMetricWeight(grams: number): { amount: number; amountText: string; unit: string } {
  if (grams >= 1000) {
    const kg = Math.round((grams / 1000) * 100) / 100;
    return { amount: kg, amountText: String(kg), unit: 'kg' };
  }
  const rounded = roundMetricNumber(grams);
  return { amount: rounded, amountText: String(rounded), unit: 'g' };
}

function formatMetricVolume(ml: number): { amount: number; amountText: string; unit: string } {
  if (ml >= 1000) {
    const liters = Math.round((ml / 1000) * 100) / 100;
    return { amount: liters, amountText: String(liters), unit: 'L' };
  }
  const rounded = roundMetricNumber(ml);
  return { amount: rounded, amountText: String(rounded), unit: 'ml' };
}

function formatUsWeight(grams: number): { amount: number; amountText: string; unit: string } {
  if (grams >= 453.592 * 0.95) {
    const lbs = Math.round((grams / 453.592) * 100) / 100;
    return {
      amount: lbs,
      amountText: formatScaledAmount(lbs, 1),
      unit: lbs === 1 ? 'lb' : 'lbs',
    };
  }
  const oz = Math.round((grams / 28.3495) * 10) / 10;
  return {
    amount: oz,
    amountText: formatScaledAmount(oz, 1),
    unit: 'oz',
  };
}

function formatUsVolume(ml: number): { amount: number; amountText: string; unit: string } {
  if (ml >= 55) {
    const cups = ml / 236.588;
    const text = formatScaledAmount(cups, 1);
    return {
      amount: Math.round(cups * 100) / 100,
      amountText: text,
      unit: cups <= 1.05 ? 'cup' : 'cups',
    };
  }
  if (ml >= 14) {
    const tbsp = ml / 14.787;
    return {
      amount: Math.round(tbsp * 100) / 100,
      amountText: formatScaledAmount(tbsp, 1),
      unit: 'tbsp',
    };
  }
  const tsp = ml / 4.929;
  return {
    amount: Math.round(tsp * 100) / 100,
    amountText: formatScaledAmount(tsp, 1),
    unit: 'tsp',
  };
}

export function convertIngredientMeasurement(
  amount: number | null,
  unit: string,
  ingredientName: string,
  scale: number,
  targetSystem: UnitSystem,
  metricOverride?: 'g' | 'ml'
): ConvertedMeasurement {
  const cleanUnit = (unit || '').trim();
  if (amount === null || Number.isNaN(amount)) {
    return { amount: null, amountText: '', unit: cleanUnit, converted: false };
  }

  const scaled = amount * scale;
  const fallback: ConvertedMeasurement = {
    amount: Math.round(scaled * 100) / 100,
    amountText: formatScaledAmount(amount, scale),
    unit: cleanUnit,
    converted: false,
  };

  if (targetSystem === 'original' || !cleanUnit) {
    return fallback;
  }

  const canonical = UNIT_ALIASES[cleanUnit.toLowerCase().replace(/\.$/, '')];
  if (!canonical) {
    return fallback;
  }

  if (targetSystem === 'metric' || targetSystem === 'grams') {
    const forceGrams = targetSystem === 'grams' || metricOverride === 'g';
    const forceMl = targetSystem !== 'grams' && metricOverride === 'ml';
    const solidDensity = findDensityGramsPerCup(ingredientName);
    const effectiveDensity = solidDensity ?? findLiquidDensityGramsPerCup(ingredientName);
    const gramsPerMl = effectiveDensity / 236.588;

    if (canonical === 'g' || canonical === 'kg') {
      const grams = canonical === 'kg' ? scaled * 1000 : scaled;
      if (forceMl) {
        const m = formatMetricVolume(grams / gramsPerMl);
        return { ...m, converted: true };
      }
      const m = formatMetricWeight(grams);
      return { ...m, converted: false };
    }
    if (canonical === 'ml' || canonical === 'l') {
      const ml = canonical === 'l' ? scaled * 1000 : scaled;
      if (forceGrams) {
        const m = formatMetricWeight(ml * gramsPerMl);
        return { ...m, converted: true };
      }
      // If source recipe wrote ml for a known solid/creamy item like Greek yogurt, show grams unless forced ml
      if (!forceMl && solidDensity) {
        const m = formatMetricWeight(ml * gramsPerMl);
        return { ...m, converted: true };
      }
      const m = formatMetricVolume(ml);
      return { ...m, converted: false };
    }

    // US weight -> Metric weight (or ml if manually overridden in metric mode)
    if (canonical === 'oz') {
      const grams = scaled * 28.3495;
      const m = forceMl
        ? formatMetricVolume(grams / gramsPerMl)
        : formatMetricWeight(grams);
      return { ...m, converted: true };
    }
    if (canonical === 'lb') {
      const grams = scaled * 453.592;
      const m = forceMl
        ? formatMetricVolume(grams / gramsPerMl)
        : formatMetricWeight(grams);
      return { ...m, converted: true };
    }
    if (canonical === 'stick' && /butter|margarine/i.test(ingredientName)) {
      const grams = scaled * 113.4;
      const m = formatMetricWeight(grams);
      return { ...m, converted: true };
    }

    // US volume -> Grams (in All-Grams mode, forced 'g', or known solids/dairy) or ml
    const mlFactor = US_VOLUME_TO_ML[canonical];
    if (mlFactor) {
      const ml = scaled * mlFactor;
      if (forceGrams || (!forceMl && solidDensity)) {
        const m = formatMetricWeight(ml * gramsPerMl);
        return { ...m, converted: true };
      }
      const m = formatMetricVolume(ml);
      return { ...m, converted: true };
    }

    return fallback;
  }

  // targetSystem === 'us'
  if (canonical === 'g') {
    const us = formatUsWeight(scaled);
    return { ...us, converted: true };
  }
  if (canonical === 'kg') {
    const us = formatUsWeight(scaled * 1000);
    return { ...us, converted: true };
  }
  if (canonical === 'ml') {
    const us = formatUsVolume(scaled);
    return { ...us, converted: true };
  }
  if (canonical === 'l') {
    const us = formatUsVolume(scaled * 1000);
    return { ...us, converted: true };
  }

  return fallback;
}

/**
 * Converts cooking/oven temperatures inside recipe step instructions
 * cleanly between °F and °C when unit system is switched.
 */
export function convertStepTemperatures(
  instruction: string,
  targetSystem: UnitSystem
): string {
  if (targetSystem === 'original' || !instruction) return instruction;

  if (targetSystem === 'metric' || targetSystem === 'grams') {
    // Simplify dual format like "350°F (175°C)" -> "175°C"
    let text = instruction.replace(
      /(\d+(?:\.\d+)?)\s*°?\s*F\s*\(\s*(\d+(?:\.\d+)?)\s*°?\s*C\s*\)/gi,
      '$2°C'
    );
    // Convert standalone Fahrenheit like "425°F" or "375 degrees F" -> "220°C"
    text = text.replace(
      /(\d+(?:\.\d+)?)\s*(?:°\s*F|degrees?\s*F)\b/gi,
      (_, rawF) => {
        const f = parseFloat(rawF);
        const c = Math.round(((f - 32) * 5) / 9 / 5) * 5;
        return `${c}°C`;
      }
    );
    return text;
  }

  // targetSystem === 'us'
  // Simplify dual format like "350°F (175°C)" -> "350°F"
  let text = instruction.replace(
    /(\d+(?:\.\d+)?)\s*°?\s*F\s*\(\s*(\d+(?:\.\d+)?)\s*°?\s*C\s*\)/gi,
    '$1°F'
  );
  // Simplify reverse dual format like "175°C (350°F)" -> "350°F"
  text = text.replace(
    /(\d+(?:\.\d+)?)\s*°?\s*C\s*\(\s*(\d+(?:\.\d+)?)\s*°?\s*F\s*\)/gi,
    '$2°F'
  );
  // Convert standalone Celsius like "180°C" or "200 degrees C" -> "355°F"
  text = text.replace(
    /(\d+(?:\.\d+)?)\s*(?:°\s*C|degrees?\s*C)\b/gi,
    (_, rawC) => {
      const c = parseFloat(rawC);
      const f = Math.round(((c * 9) / 5 + 32) / 5) * 5;
      return `${f}°F`;
    }
  );
  return text;
}
