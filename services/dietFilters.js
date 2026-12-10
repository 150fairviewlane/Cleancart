// Allergen and diet checks from ingredient text plus Open Food Facts tags.
// "May contain" warnings count as contains, to stay on the safe side.

export const ALLERGENS = [
  { key: "milk", label: "Milk" },
  { key: "eggs", label: "Eggs" },
  { key: "peanuts", label: "Peanuts" },
  { key: "tree_nuts", label: "Tree nuts" },
  { key: "soy", label: "Soy" },
  { key: "gluten", label: "Wheat / gluten" },
  { key: "fish", label: "Fish" },
  { key: "shellfish", label: "Shellfish" },
  { key: "sesame", label: "Sesame" },
];

export const DIETS = [
  { key: "gluten_free", label: "Gluten-free" },
  { key: "dairy_free", label: "Dairy-free" },
  { key: "vegetarian", label: "Vegetarian" },
  { key: "vegan", label: "Vegan" },
];

const ALLERGEN_WORDS = {
  milk: /\b(milk|cream|butter|cheese|whey|casein(ate)?|lactose|yogurt|ghee|buttermilk)\b/,
  eggs: /\b(eggs?|egg\s+whites?|albumen|mayonnaise)\b/,
  peanuts: /\bpeanuts?\b/,
  tree_nuts: /\b(almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?|brazil\s+nuts?)\b/,
  soy: /\b(soy|soya|soybeans?|edamame|tofu|lecithin\s*\(soy\))\b/,
  gluten: /\b(wheat|barley|rye|malt|spelt|semolina|durum|farina|gluten|triticale)\b/,
  fish: /\b(anchov(y|ies)|tuna|salmon|cod|tilapia|fish|pollock|sardines?)\b/,
  shellfish: /\b(shrimp|crab|lobster|clams?|oysters?|scallops?|mussels?|crayfish)\b/,
  sesame: /\b(sesame|tahini)\b/,
};

const OFF_TAGS = {
  milk: "en:milk", eggs: "en:eggs", peanuts: "en:peanuts", tree_nuts: "en:nuts", soy: "en:soybeans",
  gluten: "en:gluten", fish: "en:fish", shellfish: "en:crustaceans", sesame: "en:sesame-seeds",
};

const MEAT = /\b(beef|pork|chicken|turkey|lamb|bacon|ham|gelatin|lard|meat|veal|duck|anchov(y|ies)|fish|tuna|salmon|shrimp|crab|broth\s+of\s+beef|chicken\s+broth|beef\s+stock)\b/;
const NON_VEGAN = /\b(honey|beeswax|carmine|shellac)\b/;

/** Allergen keys present in a product. */
export function detectAllergens(ingredientsText, offAllergenTags = []) {
  const text = String(ingredientsText || "").toLowerCase()
    // "dairy-free", "milk-free", "gluten free" etc. are claims, not ingredients
    .replace(/\b(\w+)[\s-]free\b/g, "");
  const found = new Set();
  for (const [key, re] of Object.entries(ALLERGEN_WORDS)) if (re.test(text)) found.add(key);
  for (const [key, tag] of Object.entries(OFF_TAGS)) if (offAllergenTags.includes(tag)) found.add(key);
  return [...found];
}

/** Diet flags this product meets, from its allergens and ingredients. */
export function dietFlags(ingredientsText, allergens) {
  const text = String(ingredientsText || "").toLowerCase();
  if (!text) return [];
  const a = new Set(allergens);
  const flags = [];
  if (!a.has("gluten")) flags.push("gluten_free");
  if (!a.has("milk")) flags.push("dairy_free");
  const meat = MEAT.test(text) || a.has("fish") || a.has("shellfish");
  if (!meat) flags.push("vegetarian");
  if (!meat && !a.has("milk") && !a.has("eggs") && !NON_VEGAN.test(text)) flags.push("vegan");
  return flags;
}

/** Why a product fails the user's allergen and diet filters (empty = passes). */
export function dietConflicts(product, { avoidAllergens = [], diets = [] }) {
  const out = [];
  for (const a of avoidAllergens) if (product.allergens?.includes(a)) out.push(`contains ${ALLERGENS.find((x) => x.key === a)?.label ?? a}`);
  if (product.vetting_status === "verified") {
    for (const d of diets) if (!product.diet_flags?.includes(d)) out.push(`not ${DIETS.find((x) => x.key === d)?.label ?? d}`);
  }
  return out;
}
