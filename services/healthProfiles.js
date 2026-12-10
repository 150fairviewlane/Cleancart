// Health profile rules. Data-driven: add a condition by adding an entry below.
//
// Each rule has an effect:
//   exclude  - the product is removed from the picks (hard filter)
//   penalty  - subtract `points` from the personal score (negative = bonus)
//   warn     - keep the product, show the reason on its card
//
// Thresholds are per 100 g, based on the UK FSA "high" front-of-pack levels
// (sugar 22.5 g, fat 17.5 g, saturated fat 5 g, salt 1.5 g = sodium 600 mg)
// and US FDA guidance where noted. This is general guidance, not medical advice.

const has = (re) => (c) => re.test(c.text) || re.test(c.title);
const ingr = (re) => (c) => re.test(c.text);
const nut = (field, gt) => (c) => c.nutrition?.[field] != null && c.nutrition[field] > gt;
const firstIngredients = (n, re) => (c) => c.text.split(/,|\(|\)/).slice(0, n).some((x) => re.test(x));

const SUGAR_ALCOHOLS = /\b(sorbitol|mannitol|xylitol|maltitol|erythritol|isomalt|lactitol)\b/;
const ADDED_SUGAR = /\b(sugar|cane sugar|corn syrup|dextrose|fructose|glucose|sucrose|maltose|honey|agave|molasses|syrup|cane juice|maltodextrin)\b/;
const SPICY = /\b(chil(i|e|li)|cayenne|jalape[nñ]o|habanero|hot sauce|sriracha|spicy|buffalo|chipotle|red pepper flakes|wasabi)\b/;
const HIGH_MERCURY = /\b(swordfish|shark|king mackerel|tilefish|bigeye tuna|marlin|orange roughy)\b/;
const VITAMIN_K = /\b(kale|spinach|collard|swiss chard|chard|turnip greens|mustard greens|brussels sprouts|broccoli|parsley|natto|green tea|beet greens|romaine)\b/;
const HIGH_POTASSIUM_FOODS = /\b(banana|potato|sweet potato|tomato|orange juice|oranges?|avocado|spinach|beans|lentils|dried apricots?|raisins|coconut water)\b/;
const PURINES = /\b(liver|kidney|sweetbreads?|organ meat|anchov(y|ies)|sardines?|herring|mackerel|mussels|scallops|trout|haddock|codfish)\b/;
const LOW_FODMAP_TRIGGERS = /\b(onion|garlic|shallot|leek)\b/;

export const HEALTH_CONDITIONS = [
  {
    key: "celiac",
    label: "Celiac / gluten allergy",
    group: "Allergies & intolerances",
    rules: [
      { effect: "exclude", test: (c) => c.allergens.includes("gluten"), reason: "Contains or may contain gluten" },
      { effect: "warn", test: (c) => /\boats?\b/.test(c.text) && !/gluten[\s-]free/.test(c.text + c.title), reason: "Oats not labeled gluten-free" },
      { effect: "penalty", points: -1, test: (c) => /gluten[\s-]free/.test(c.title + " " + c.text) || c.labels.includes("en:gluten-free"), reason: "Labeled gluten-free" },
    ],
  },
  {
    key: "lactose_intolerance",
    label: "Lactose intolerance",
    group: "Allergies & intolerances",
    rules: [
      { effect: "exclude", test: (c) => c.allergens.includes("milk") && !/lactose[\s-]free/.test(c.title + " " + c.text), reason: "Contains dairy" },
    ],
  },
  {
    key: "hypertension",
    label: "High blood pressure",
    group: "Heart & blood pressure",
    rules: [
      { effect: "penalty", points: 2, test: nut("sodium_mg", 600), reason: "High sodium for blood pressure profile" },
      { effect: "penalty", points: 1, test: (c) => c.nutrition?.sodium_mg > 400 && c.nutrition.sodium_mg <= 600, reason: "Moderate sodium" },
      { effect: "warn", test: (c) => !c.nutrition && firstIngredients(3, /\bsalt\b/)(c), reason: "Salt is a top ingredient" },
    ],
  },
  {
    key: "heart_health",
    label: "High cholesterol / heart health",
    group: "Heart & blood pressure",
    rules: [
      { effect: "penalty", points: 3, test: (c) => /hydrogenated/.test(c.text) || nut("trans_fat_g", 0)(c), reason: "Contains trans fat" },
      { effect: "penalty", points: 2, test: nut("saturated_fat_g", 5), reason: "High saturated fat" },
      { effect: "penalty", points: 1, test: (c) => c.nutrition?.saturated_fat_g > 3 && c.nutrition.saturated_fat_g <= 5, reason: "Moderate saturated fat" },
      { effect: "penalty", points: 1, test: nut("sodium_mg", 600), reason: "High sodium" },
    ],
  },
  {
    key: "diabetes",
    label: "Type 2 diabetes / prediabetes",
    group: "Metabolic",
    rules: [
      { effect: "penalty", points: 2, test: (c) => nut("added_sugars_g", 5)(c) || nut("sugars_g", 10)(c), reason: "High sugar" },
      { effect: "penalty", points: 1, test: firstIngredients(3, ADDED_SUGAR), reason: "Added sugar is a top ingredient" },
      { effect: "penalty", points: 1, test: firstIngredients(1, /\b(enriched|bleached)?\s*(wheat )?flour\b|\bwhite rice\b/), reason: "Refined carbs first" },
      { effect: "warn", test: (c) => c.nutrition?.carbs_g != null && c.nutrition.carbs_g - (c.nutrition.fiber_g || 0) > 45, reason: "High net carbs" },
    ],
  },
  {
    key: "kidney_disease",
    label: "Kidney disease (CKD)",
    group: "Kidney",
    rules: [
      { effect: "penalty", points: 2, test: nut("sodium_mg", 600), reason: "High sodium for kidney profile" },
      { effect: "penalty", points: 2, test: ingr(/phos/), reason: "Phosphate additives" },
      { effect: "penalty", points: 2, test: ingr(/\bpotassium (chloride|lactate|phosphate|citrate|sorbate|benzoate|bicarbonate)\b|salt substitute/), reason: "Potassium additives" },
      { effect: "warn", test: has(HIGH_POTASSIUM_FOODS), reason: "Often high in potassium, check your limit" },
    ],
  },
  {
    key: "crohns",
    label: "Crohn's / IBD",
    group: "Digestive",
    rules: [
      { effect: "penalty", points: 1, test: ingr(/\bcarrageenan\b/), reason: "Carrageenan, a common IBD trigger" },
      { effect: "warn", test: ingr(SUGAR_ALCOHOLS), reason: "Sugar alcohols can trigger symptoms" },
      { effect: "warn", test: ingr(/\b(polysorbate 80|carboxymethylcellulose|cellulose gum)\b/), reason: "Emulsifier some people with IBD avoid" },
      { effect: "warn", test: has(SPICY), reason: "Spicy" },
      { effect: "warn", test: (c) => nut("fiber_g", 6)(c) || has(/\b(popcorn|whole nuts|seeds|bran)\b/)(c), reason: "High in insoluble fiber" },
    ],
  },
  {
    key: "ibs_low_fodmap",
    label: "IBS (low-FODMAP)",
    group: "Digestive",
    rules: [
      { effect: "penalty", points: 2, test: ingr(/\b(inulin|chicory root)\b/), reason: "Inulin / chicory root (high FODMAP)" },
      { effect: "penalty", points: 2, test: ingr(/high[\s-]*fructose/), reason: "HFCS (high FODMAP)" },
      { effect: "penalty", points: 2, test: ingr(SUGAR_ALCOHOLS), reason: "Sugar alcohols (high FODMAP)" },
      { effect: "penalty", points: 1, test: has(LOW_FODMAP_TRIGGERS), reason: "Onion or garlic (high FODMAP)" },
      { effect: "penalty", points: 1, test: ingr(/\b(honey|agave)\b/), reason: "Honey or agave (high FODMAP)" },
    ],
  },
  {
    key: "gerd",
    label: "Acid reflux (GERD)",
    group: "Digestive",
    rules: [
      { effect: "warn", test: has(SPICY), reason: "Spicy, a common reflux trigger" },
      { effect: "warn", test: has(/\b(tomato(es)?|marinara|salsa|oranges?|lemons?|limes?|grapefruits?|vinegar)\b/), reason: "Acidic" },
      { effect: "warn", test: nut("fat_g", 17.5), reason: "High fat" },
      { effect: "warn", test: has(/\b(peppermint|chocolate|cocoa|coffee|caffeine|carbonated)\b/), reason: "Common reflux trigger" },
    ],
  },
  {
    key: "gout",
    label: "Gout",
    group: "Metabolic",
    rules: [
      { effect: "penalty", points: 2, test: has(PURINES), reason: "High in purines" },
      { effect: "penalty", points: 2, test: ingr(/high[\s-]*fructose/), reason: "HFCS raises uric acid" },
      { effect: "penalty", points: 1, test: ingr(/\byeast extract\b/), reason: "Yeast extract (purines)" },
      { effect: "penalty", points: 2, test: has(/\bbeer\b/), reason: "Beer (purines)" },
    ],
  },
  {
    key: "pregnancy",
    label: "Pregnancy",
    group: "Life stage",
    rules: [
      { effect: "warn", test: has(HIGH_MERCURY), reason: "High-mercury fish, avoid during pregnancy" },
      { effect: "warn", test: has(/\b(unpasteuri[sz]ed|raw milk)\b/), reason: "Unpasteurized" },
      { effect: "warn", test: has(/\b(deli|lunch meat|luncheon|hot dogs?|salami|pepperoni|bologna|smoked salmon|lox)\b/), reason: "Deli meat or smoked fish, heat until steaming" },
      { effect: "warn", test: has(/\b(caffeine|energy drink|coffee)\b/), reason: "Contains caffeine, limit to 200 mg a day" },
    ],
  },
  {
    key: "warfarin",
    label: "Taking warfarin",
    group: "Medications",
    rules: [
      { effect: "warn", test: has(VITAMIN_K), reason: "High in vitamin K, keep your intake consistent week to week" },
    ],
  },
];

const BY_KEY = new Map(HEALTH_CONDITIONS.map((c) => [c.key, c]));

export const healthConditionOptions = () =>
  HEALTH_CONDITIONS.map(({ key, label, group }) => ({ key, label, group }));

export function sanitizeConditions(keys) {
  return Array.isArray(keys) ? keys.filter((k) => BY_KEY.has(k)) : [];
}

/**
 * Applies the user's conditions to one product.
 * @returns {{excluded: string[], penalty: number, reasons: {effect: string, reason: string, condition: string}[]}}
 */
export function evaluateHealth(product, conditionKeys) {
  const ctx = {
    text: String(product.ingredients_text || "").toLowerCase(),
    title: String(product.title || "").toLowerCase(),
    nutrition: product.nutrition || null,
    allergens: product.allergens || [],
    labels: product.labels || [],
  };
  const result = { excluded: [], penalty: 0, reasons: [] };
  for (const key of conditionKeys) {
    const cond = BY_KEY.get(key);
    if (!cond) continue;
    for (const rule of cond.rules) {
      let hit = false;
      try { hit = rule.test(ctx); } catch { hit = false; }
      if (!hit) continue;
      const entry = { effect: rule.effect, reason: rule.reason, condition: cond.label };
      if (rule.effect === "exclude") result.excluded.push(`${rule.reason} (${cond.label})`);
      if (rule.effect === "penalty") result.penalty += rule.points;
      result.reasons.push(entry);
    }
  }
  return result;
}
