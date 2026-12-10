// Deterministic recipe-ingredient parser. Turns "1 can (15 ounces) black beans, drained"
// into a structured grocery line, with no AI call. Used by the MyPlate importer,
// the house meal seed, and the meal-to-shopping-list expansion.

const FRACTIONS = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };

// unit aliases -> canonical unit
const UNIT_ALIASES = [
  ["tablespoon", /^(tablespoons?|tbsps?\.?|tbs\.?|T)$/],
  ["teaspoon", /^(teaspoons?|tsps?\.?|t)$/],
  ["cup", /^(cups?|c\.?)$/i],
  ["ounce", /^(ounces?|oz\.?)$/i],
  ["fluid ounce", /^(fl\.? ?oz\.?)$/i],
  ["pound", /^(pounds?|lbs?\.?)$/i],
  ["gram", /^(grams?|g)$/i],
  ["kilogram", /^(kilograms?|kg)$/i],
  ["milliliter", /^(milliliters?|ml)$/i],
  ["liter", /^(liters?|l)$/i],
  ["quart", /^(quarts?|qts?\.?)$/i],
  ["pint", /^(pints?|pts?\.?)$/i],
  ["gallon", /^(gallons?|gal\.?)$/i],
  ["can", /^cans?$/i],
  ["jar", /^jars?$/i],
  ["package", /^(packages?|pkgs?\.?|packets?)$/i],
  ["box", /^box(es)?$/i],
  ["bag", /^bags?$/i],
  ["bottle", /^bottles?$/i],
  ["container", /^containers?$/i],
  ["carton", /^cartons?$/i],
  ["loaf", /^(loaf|loaves)$/i],
  ["bunch", /^bunch(es)?$/i],
  ["head", /^heads?$/i],
  ["clove", /^cloves?$/i],
  ["slice", /^slices?$/i],
  ["stalk", /^stalks?$/i],
  ["sprig", /^sprigs?$/i],
  ["pinch", /^pinch(es)?$/i],
  ["dash", /^dash(es)?$/i],
  ["dozen", /^dozens?$/i],
  ["piece", /^pieces?$/i],
  ["ear", /^ears?$/i],
];

/** Units you buy as whole store packages; the count scales directly into pack_count. */
export const PACKAGE_UNITS = new Set(["can", "jar", "package", "box", "bag", "bottle", "container", "carton", "loaf", "bunch", "head"]);

const SIZE_WORDS = /^(small|medium|large|extra-large|jumbo)$/i;

// Prep and state words that don't belong in a store search.
const PREP_WORDS = /\b(chopped|finely|coarsely|roughly|thinly|diced|minced|sliced|peeled|seeded|cored|cubed|halved|quartered|trimmed|rinsed|drained|divided|softened|melted|beaten|cooked|uncooked|raw|fresh(ly)?|to taste|as needed|optional|packed|heaping|level|cut into [\w\s-]+|about|approximately)\b/gi;

// Pantry staples are assumed on hand (matches the Claude parser's rule).
const PANTRY = /^(water|ice|salt|(ground |cracked )?(black |white )?pepper|salt and pepper|(vegetable|canola|olive|cooking|extra[- ]virgin olive) oil|oil|nonstick cooking spray|cooking spray)$/i;

// Ordered aisle rules: first match wins. Aisle names must match AISLES in claude.js.
const AISLE_RULES = [
  ["Frozen", /\bfrozen\b/],
  ["Canned & Jarred", /\b(canned|can of|tomato (sauce|paste)|crushed tomatoes|diced tomatoes|stewed tomatoes|broth|stock|marinara|pasta sauce|salsa|pickles?|olives|beans, canned|evaporated milk|coconut milk|pumpkin puree)\b/],
  ["Meat & Seafood", /\b(chicken|turkey|beef|steak|pork|ham|bacon|sausage|lamb|veal|ground meat|meatballs?|salmon|tuna|tilapia|cod|catfish|shrimp|fish|crab|scallops?|pollock|sirloin|chuck|brisket|ribs?|roast)\b/],
  ["Pasta, Rice & Grains", /\b(pasta|spaghetti|penne|macaroni|elbow|noodles?|lasagna|ziti|shells?|egg noodles|linguine|fettuccine|rotini|rice|quinoa|couscous|barley|oats|oatmeal|grits|cornmeal|bulgur)\b/],
  ["Dairy & Eggs", /\b(buttermilk|milk|cheese|cheddar|mozzarella|parmesan|ricotta|butter|yogurt|cream|sour cream|eggs?|egg whites?|half[- ]and[- ]half|cottage cheese)\b/],
  ["Bakery & Bread", /\b(pizza dough|bread|buns?|rolls?|tortillas?|pita|bagels?|english muffins?|croutons?|bread ?crumbs|panko)\b/],
  ["Breakfast & Cereal", /\b(granola|cereal|pancake mix)\b/],
  ["Condiments & Sauces", /\b(wing sauce|enchilada sauce|pizza sauce|ketchup|mustard|mayonnaise|mayo|soy sauce|worcestershire|hot sauce|barbecue sauce|bbq sauce|vinegar|dressing|syrup|honey|jam|jelly|peanut butter|teriyaki|sriracha)\b/],
  ["Spices & Baking", /\b(ground (black |white )?pepper|black pepper|peppercorns?|flour|sugar|baking (soda|powder)|yeast|vanilla|cinnamon|paprika|cumin|chili powder|oregano|basil, dried|dried|thyme|garlic powder|onion powder|italian seasoning|seasoning|nutmeg|cornstarch|bay leaf|bay leaves|cocoa|spice|rosemary|sage|parsley flakes|red pepper flakes|cayenne)\b/],
  ["Produce", /\b(apples?|bananas?|berries|strawberries|blueberries|grapes|lemons?|limes?|oranges?|peaches|pears?|avocados?|tomato(es)?|potato(es)?|sweet potato(es)?|onions?|garlic|carrots?|celery|peppers?|bell peppers?|jalape[nñ]os?|lettuce|romaine|spinach|kale|cabbage|coleslaw mix|eggplants?|broccoli|cauliflower|zucchini|squash|cucumbers?|mushrooms?|green beans|corn|peas|asparagus|cilantro|parsley|basil|scallions?|green onions?|ginger|herbs?|fruit|vegetables?)\b/],
  ["Pantry", /\b(beans|lentils|chickpeas|peanuts|almonds|walnuts|pecans|nuts|seeds|raisins|crackers|cereal|chips)\b/],
  ["Beverages", /\b(juice|coffee|tea|soda|sparkling water)\b/],
];

/** Fresh single-ingredient foods with no label to check (mirrors the Claude parser's whole_food). */
const WHOLE_FOOD = /^(?!.*\b(canned|frozen|dried|juice|sauce|powder|paste|broth|stock|sausage|bacon|ham|deli|smoked|breaded|seasoned|marinated|nuggets|patties)\b).*\b(apples?|bananas?|berries|strawberries|blueberries|grapes|lemons?|limes?|oranges?|peaches|pears?|avocados?|tomato(es)?|potato(es)?|onions?|garlic|carrots?|celery|peppers?|jalape[nñ]os?|lettuce|romaine|spinach|kale|cabbage|broccoli|cauliflower|zucchini|squash|eggplants?|corn|cucumbers?|mushrooms?|green beans|asparagus|cilantro|parsley|basil|scallions?|green onions?|ginger|chicken|turkey|beef|steak|pork|lamb|salmon|tilapia|cod|catfish|shrimp|fish|eggs?|sirloin|chuck|brisket)\b/;

function parseNumber(s) {
  s = s.trim();
  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return Number(m[1]) / Number(m[2]);
  return Number(s);
}

function canonicalUnit(word) {
  for (const [unit, re] of UNIT_ALIASES) if (re.test(word)) return unit;
  return null;
}

/** Light singular form, used only as a merge key. */
export function ingredientKey(name) {
  return String(name).toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/).filter(Boolean)
    .map((w) => (w.length > 3 && /(oes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w))
    .join(" ");
}

export function classifyAisle(name) {
  const n = name.toLowerCase();
  for (const [aisle, re] of AISLE_RULES) if (re.test(n)) return aisle;
  return "Other";
}

/**
 * Parses one recipe ingredient line.
 * @returns {{raw, name, search_query, quantity: number|null, quantity_max: number|null, unit: string|null,
 *            size_note: string|null, aisle: string, kind: 'whole_food'|'packaged', pantry: boolean, optional: boolean}}
 */
export function parseIngredient(rawLine) {
  const raw = String(rawLine || "").replace(/\s+/g, " ").trim();
  let s = raw.replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g, (f) => " " + FRACTIONS[f]).replace(/(\d)\s+(\d\/\d)/g, "$1 $2").trim();
  const optional = /\boptional\b/i.test(s);
  s = s.replace(/^[-*•]\s*/, "");

  let quantity = null;
  let quantityMax = null;
  const q = s.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?))?\s*/);
  if (q) {
    quantity = parseNumber(q[1]);
    quantityMax = q[2] ? parseNumber(q[2]) : null;
    s = s.slice(q[0].length);
  }

  // "(15 ounce)" right after the number is a package size: "1 (15 ounce) can beans"
  let sizeNote = null;
  const pre = s.match(/^\(([^)]*)\)\s*/);
  if (pre) { sizeNote = pre[1].trim(); s = s.slice(pre[0].length); }

  let unit = null;
  const words = s.split(" ");
  // skip size words before the unit: "1 large can"
  let i = 0;
  const sizes = [];
  while (i < words.length && SIZE_WORDS.test(words[i])) sizes.push(words[i++]);
  if (i < words.length) {
    const u = canonicalUnit(words[i].replace(/[.,]$/, ""));
    // A single-letter unit like "t"/"g"/"l"/"c" only counts after a number.
    if (u && (quantity != null || words[i].length > 2)) { unit = u; i++; }
  }
  if (sizes.length) sizeNote = [sizeNote, sizes.join(" ")].filter(Boolean).join(", ");
  s = words.slice(i).join(" ");
  s = s.replace(/^of\s+/i, "");

  // "(15 ounces)" after the unit is also a package size
  const post = s.match(/^\(([^)]*)\)\s*/);
  if (post) { sizeNote = [sizeNote, post[1].trim()].filter(Boolean).join(", "); s = s.slice(post[0].length); }

  // Everything after the first comma is prep ("onion, chopped"), unless it's "salt and pepper, to taste".
  const canned = unit === "can" || unit === "jar";
  let name = s.split(",")[0];
  // For cans and jars, "diced"/"sliced" describe the product, so keep them.
  name = name.replace(/\([^)]*\)/g, " ").replace(canned ? /\b(drained|rinsed|undrained|divided|optional)\b/gi : PREP_WORDS, " ").replace(/\s+/g, " ").replace(/^(and|or|of)\s+|\s+(and|or)$/gi, "").trim();
  if (!name) name = s.replace(/\([^)]*\)/g, " ").trim() || raw;
  name = name.replace(/\s+/g, " ").trim();

  const lower = name.toLowerCase();
  const pantry = PANTRY.test(lower);
  const aisle = canned && !/\b(sauce|salsa|pickles?|olives|peanut butter|jam|jelly|honey|mayonnaise)\b/.test(lower)
    ? "Canned & Jarred" : classifyAisle(lower);
  const kind = !canned && ["Produce", "Meat & Seafood", "Dairy & Eggs"].includes(aisle) && WHOLE_FOOD.test(lower) ? "whole_food" : "packaged";
  const searchQuery = unit === "can" && !/\bcanned\b/.test(lower) ? `canned ${lower}` : lower;
  return {
    raw, name, search_query: searchQuery, quantity, quantity_max: quantityMax, unit,
    size_note: sizeNote, aisle, kind, pantry, optional,
  };
}

// ---------- scaling and display ----------

const NICE = [[0, ""], [1 / 8, "1/8"], [1 / 4, "1/4"], [1 / 3, "1/3"], [3 / 8, "3/8"], [1 / 2, "1/2"], [5 / 8, "5/8"], [2 / 3, "2/3"], [3 / 4, "3/4"], [7 / 8, "7/8"], [1, ""]];

export function formatQuantity(n) {
  if (n == null || !Number.isFinite(n)) return "";
  if (n >= 10) return String(Math.round(n));
  const whole = Math.floor(n);
  const frac = n - whole;
  let best = NICE[0];
  for (const c of NICE) if (Math.abs(c[0] - frac) < Math.abs(best[0] - frac)) best = c;
  const w = best[0] === 1 ? whole + 1 : whole;
  if (!best[1]) return String(w);
  return w ? `${w} ${best[1]}` : best[1];
}

const PLURAL = { box: "boxes", bunch: "bunches", loaf: "loaves", dash: "dashes", pinch: "pinches" };
const unitLabel = (unit, n) => (!unit ? "" : n > 1 ? PLURAL[unit] || `${unit}s` : unit);

/** Scaled amount; things you count ("3 carrots") round up to whole items. */
export function scaledAmount(ing, factor = 1) {
  if (ing.quantity == null) return null;
  const n = ing.quantity * factor;
  return ing.unit ? n : Math.ceil(n - 1e-9);
}

/** "2 cans", "1 1/2 pounds", "3" for an amount of an ingredient. */
export function formatAmount(n, ing) {
  if (n == null) return ing.size_note ? ing.size_note : "as needed";
  const amount = formatQuantity(n);
  const unit = unitLabel(ing.unit, n);
  const size = ing.size_note && ing.unit && PACKAGE_UNITS.has(ing.unit) ? ` (${ing.size_note})` : "";
  return [amount, unit].filter(Boolean).join(" ") + size;
}

export const quantityText = (ing, factor = 1) => formatAmount(scaledAmount(ing, factor), ing);

/** Store packages to buy for a scaled ingredient. Package units and eggs scale; bulk items stay at one pack per batch. */
export function packCount(ing, factor = 1) {
  const n = (ing.quantity ?? 1) * factor;
  if (ing.unit && PACKAGE_UNITS.has(ing.unit)) return clampPacks(Math.ceil(n - 1e-9));
  if (ing.unit === "dozen") return clampPacks(Math.ceil(n - 1e-9));
  if (/\beggs?\b/i.test(ing.name) && !ing.unit) return clampPacks(Math.ceil(n / 12 - 1e-9));
  // pounds of meat: about one family pack per 2 lb
  if (ing.unit === "pound" && ing.aisle === "Meat & Seafood") return clampPacks(Math.ceil(n / 2 - 1e-9));
  return clampPacks(factor > 1.5 ? Math.ceil(factor - 0.5) : 1);
}

const clampPacks = (n) => Math.max(1, Math.min(24, n || 1));
