// Recipe amounts vs. store package sizes, so we buy what a recipe needs
// (1/4 cup of soy sauce -> a 10 oz bottle, not a 64 oz jug).
//
// Volume and weight share one scale, "ml-equivalent", assuming a density of
// about 1 g/ml. That's close for sauces, broths, dairy and most groceries, and
// it only has to tell a 10 oz bottle from a 64 oz one.

const VOLUME = new Set(["teaspoon", "tablespoon", "cup", "fluid ounce", "pint", "quart", "gallon", "milliliter", "liter"]);
// A cup of rice, flour or cheese weighs less than a cup of water. When a recipe
// measures by volume and the package is sold by weight, scale the need by this.
const DRY_DENSITY = 0.75;

const ML = {
  teaspoon: 4.93, tablespoon: 14.79, cup: 236.6, "fluid ounce": 29.57, pint: 473.2, quart: 946.4,
  gallon: 3785.4, milliliter: 1, liter: 1000,
  ounce: 28.35, pound: 453.6, gram: 1, kilogram: 1000,
};

// Package-size words as they appear in product titles.
const SIZE_UNITS = [
  ["fluid ounce", /^(fl\.?\s*oz\.?|fluid\s+ounces?)$/i],
  ["ounce", /^(oz\.?|ounces?)$/i],
  ["pound", /^(lbs?\.?|pounds?)$/i],
  ["gram", /^(g|grams?)$/i],
  ["kilogram", /^(kg|kilograms?)$/i],
  ["milliliter", /^(ml|milliliters?)$/i],
  ["liter", /^(l|liters?|litres?)$/i],
  ["gallon", /^(gal\.?|gallons?)$/i],
  ["quart", /^(qt\.?|quarts?)$/i],
  ["pint", /^(pt\.?|pints?)$/i],
];
const COUNT_UNIT = /^(ct\.?|count|pk|pack|pieces?|eggs?)$/i;

const sizeUnit = (word) => SIZE_UNITS.find(([, re]) => re.test(word))?.[0] || null;

const SHORT = { "fluid ounce": "fl oz", ounce: "oz", pound: "lb", gram: "g", kilogram: "kg", milliliter: "ml", liter: "L", gallon: "gal", quart: "qt", pint: "pt" };

/**
 * Reads the package size from a product title, e.g. "Kikkoman Soy Sauce, 10 fl oz"
 * or "Great Value Chicken Broth 32 oz, 2 Pack". Returns null when no size is found.
 * @returns {{ml: number|null, count: number|null, text: string} | null}
 */
export function parsePackageSize(title) {
  const t = String(title || "").replace(/,/g, " ");
  const re = /(\d+(?:\.\d+)?)\s*-?\s*(fl\.?\s*oz\.?|fluid\s+ounces?|oz\.?|ounces?|lbs?\.?|pounds?|kg|g|grams?|ml|l|liters?|litres?|gal\.?|gallons?|qt\.?|quarts?|pt\.?|pints?|ct\.?|count)\b/gi;
  const sizes = [];
  let m;
  while ((m = re.exec(t))) {
    const n = Number(m[1]);
    const word = m[2].replace(/\s+/g, " ");
    if (COUNT_UNIT.test(word)) sizes.push({ count: n });
    else { const u = sizeUnit(word); if (u) sizes.push({ ml: n * ML[u], volume: VOLUME.has(u), ounces: u === "ounce", text: `${m[1]} ${SHORT[u]}` }); }
  }
  // "2 Pack", "Pack of 3", "4 x 12 oz"
  const pack = /(\d+)\s*-?\s*(pack|pk)\b|pack\s+of\s+(\d+)|(\d+)\s*x\s*\d/i.exec(t);
  const multi = pack ? Number(pack[1] || pack[3] || pack[4]) : 1;
  const measure = sizes.find((s) => s.ml);
  const count = sizes.find((s) => s.count)?.count ?? null;
  if (!measure && !count) return null;
  if (measure) {
    return { ml: measure.ml * multi, volume: measure.volume, ounces: measure.ounces, count, text: multi > 1 ? `${multi} x ${measure.text}` : measure.text };
  }
  return { ml: null, count: count * multi, text: `${count * multi} ct` };
}

/** Recipe need in ml-equivalent from {amount, unit} parts; null when not measurable. */
export function needFromAmounts(amounts) {
  let ml = 0;
  let volume = true;
  for (const { amount, unit } of amounts) {
    if (amount == null || !unit || !ML[unit]) return null; // "2 cans", "3 carrots": handled by pack counts
    ml += amount * ML[unit];
    if (!VOLUME.has(unit)) volume = false;
  }
  return ml > 0 ? { ml, volume } : null;
}

const UNIT_WORDS = [
  ["tablespoon", /^(tablespoons?|tbsps?\.?|tbs\.?)$/i], ["teaspoon", /^(teaspoons?|tsps?\.?)$/i], ["cup", /^cups?$/i],
  ...SIZE_UNITS,
];

/** Parses a quantity text like "1/4 cup + 3 tablespoons" into a need; null if any part isn't measurable. */
export function needFromText(text) {
  const parts = String(text || "").split("+").map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return null;
  const amounts = [];
  for (const p of parts) {
    const m = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s+([a-z. ]+?)(\s*\(.*\))?$/i.exec(p);
    if (!m) return null;
    const unit = UNIT_WORDS.find(([, re]) => re.test(m[2].trim()))?.[0];
    if (!unit) return null;
    const [w, f] = m[1].includes(" ") ? m[1].split(/\s+/) : [null, m[1]];
    const frac = f.includes("/") ? Number(f.split("/")[0]) / Number(f.split("/")[1]) : Number(f);
    amounts.push({ amount: (w ? Number(w) : 0) + frac, unit });
  }
  return needFromAmounts(amounts);
}

const LIQUID = /\b(broth|stock|sauce|milk|buttermilk|cream|half[- ]and[- ]half|juice|oil|vinegar|water|syrup|honey|wine|soda|dressing|marinade|salsa|ketchup|mustard|mayonnaise|yogurt)\b/i;
/** Liquids sold in "oz" are really fluid ounces, so they get no dry-goods discount. */
export const isLiquid = (name) => LIQUID.test(String(name || ""));

/** Packages of this product needed to cover the recipe (1 if unknown). */
export function packsToCover(need, size, { liquid = false } = {}) {
  if (!need?.ml || !size?.ml) return 1;
  const needed = need.volume !== false && size.volume === false && !liquid ? need.ml * DRY_DENSITY : need.ml;
  // "64 oz" on a liquid means fluid ounces (64 fl oz = 8 cups exactly).
  const have = liquid && size.ounces ? size.ml * (ML["fluid ounce"] / ML.ounce) : size.ml;
  return Math.max(1, Math.ceil(needed / have - 0.02)); // 2% slack for rounding on labels
}
