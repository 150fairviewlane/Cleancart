// Pure logic for the meal catalog: categories, tags, profile fit, and
// expanding picked meals into grocery items (no Claude call).
import { detectAllergens, ALLERGENS, DIETS } from "./dietFilters.js";
import { needFromAmounts, needFromText } from "./quantities.js";
import { evaluateHealth } from "./healthProfiles.js";
import { ingredientKey, packCount, scaledAmount, formatAmount, parseIngredient, PACKAGE_UNITS } from "./ingredientParser.js";

export const MYPLATE_CREDIT = "Recipe: USDA MyPlate Kitchen";

export const MEAL_CATEGORIES = [
  { key: "chicken", label: "Chicken & Turkey", emoji: "🍗" },
  { key: "beef", label: "Beef", emoji: "🥩" },
  { key: "pork", label: "Pork", emoji: "🥓" },
  { key: "seafood", label: "Seafood", emoji: "🐟" },
  { key: "pasta", label: "Pasta", emoji: "🍝" },
  { key: "soups", label: "Soups & Stews", emoji: "🍲" },
  { key: "salads", label: "Salads", emoji: "🥗" },
  { key: "vegetarian", label: "Vegetarian", emoji: "🥦" },
  { key: "breakfast", label: "Breakfast", emoji: "🥞" },
  { key: "sides", label: "Sides", emoji: "🥔" },
  { key: "snacks", label: "Snacks & Desserts", emoji: "🍎" },
];
const CATEGORY_KEYS = new Set(MEAL_CATEGORIES.map((c) => c.key));
export const isMealCategory = (k) => CATEGORY_KEYS.has(k);

const RULES = [
  ["breakfast", /\b(pancakes?|waffles?|oatmeal|overnight oats|baked oats|granola|french toast|breakfast|omelet(te)?|frittata|scrambled eggs|muffins?|smoothie|parfait|hash browns?)\b/],
  ["snacks", /\b(cookies?|brownies?|cake|cupcakes?|cobbler|crisp|pudding|dessert|bars?|trail mix|dip|hummus|popsicles?|salsa|snack|bites|muffin|bread pudding|punch|lemonade|spritzer)\b/],
  ["soups", /\b(soup|stew|chili|chowder|gumbo|pozole|bisque|minestrone|goulash)\b/],
  ["salads", /\bsalad\b/],
  ["pasta", /\b(pasta|spaghetti|macaroni|mac and cheese|lasagna|penne|linguine|fettuccine|rotini|noodles?|ziti|tortellini|ravioli)\b/],
  ["seafood", /\b(fish|salmon|tuna|shrimp|tilapia|cod|catfish|crab|pollock|sardines?|scallops?|trout|halibut)\b/],
  ["chicken", /\b(chicken|turkey)\b/],
  ["beef", /\b(beef|steak|hamburgers?|burgers?|meatloaf|meatballs?|sloppy joes?|pot roast|brisket|sirloin)\b/],
  ["pork", /\b(pork|ham|bacon|sausage|chorizo|ribs)\b/],
  ["sides", /\b(potato(es)?|rice|pilaf|beans|greens|slaw|coleslaw|vegetables|veggies|corn|squash|carrots|broccoli|green beans|sweet potato(es)?|biscuits|cornbread|rolls|quinoa|couscous)\b/],
];

/** Category from the title first, then from the ingredients. */
export function inferCategory(title, ingredientNames = []) {
  const t = String(title).toLowerCase();
  for (const [key, re] of RULES) if (re.test(t)) return key;
  const ing = ingredientNames.join(" ").toLowerCase();
  for (const key of ["seafood", "chicken", "beef", "pork"]) {
    const re = RULES.find((r) => r[0] === key)[1];
    if (re.test(ing)) return key;
  }
  return "vegetarian";
}

// Recipe ingredients name foods ("spaghetti"), not label ingredients ("durum wheat"),
// so add the common foods that carry each allergen.
const MEAL_ALLERGEN_EXTRA = {
  gluten: /\b(flour|bread|breadcrumbs?|bread crumbs|panko|pasta|spaghetti|macaroni|noodles?|lasagna|penne|linguine|fettuccine|rotini|ziti|couscous|bulgur|crackers?|biscuits?|buns?|rolls?|croutons?|pie crust|soy sauce|teriyaki|pita|bagels?|english muffins?|waffles?|pancake mix|tortellini|ravioli)\b/,
  milk: /\b(parmesan|mozzarella|cheddar|ricotta|provolone|swiss|monterey jack|colby|feta|alfredo)\b/,
  soy: /\b(soy sauce|teriyaki|miso)\b/,
  fish: /\b(catfish|halibut|trout|mahi|snapper|worcestershire)\b/,
};
const NOT_GLUTEN = /\b(corn tortillas?|rice noodles?|gluten[- ]free [\w ]+|almond flour|corn ?meal|cornstarch|rice flour)\b/g;
const MEAT = /\b(beef|pork|chicken|turkey|lamb|bacon|ham|sausage|chorizo|pepperoni|meat|meatballs?|veal|duck|anchov(y|ies)|gelatin|lard|steak|sirloin|brisket|chuck|chicken broth|beef broth|chicken stock|beef stock)\b/;

/** Allergens, diet flags and descriptive tags for a meal. */
export function mealProfile(ingredients, nutrition) {
  const names = ingredients.map((i) => i.name.toLowerCase());
  const text = names.join(", ");
  const cleaned = text.replace(NOT_GLUTEN, "");
  const allergens = new Set(detectAllergens(text).filter((a) => a !== "gluten"));
  if (detectAllergens(cleaned).includes("gluten") || MEAL_ALLERGEN_EXTRA.gluten.test(cleaned)) allergens.add("gluten");
  for (const [k, re] of Object.entries(MEAL_ALLERGEN_EXTRA)) if (k !== "gluten" && re.test(text)) allergens.add(k);

  const flags = [];
  if (!allergens.has("gluten")) flags.push("gluten_free");
  if (!allergens.has("milk")) flags.push("dairy_free");
  const meat = MEAT.test(text) || allergens.has("fish") || allergens.has("shellfish");
  if (!meat) flags.push("vegetarian");
  if (!meat && !allergens.has("milk") && !allergens.has("eggs") && !/\bhoney\b/.test(text)) flags.push("vegan");

  const tags = [...flags];
  const n = nutrition || {};
  // Per-serving thresholds. Descriptive only, not health claims.
  if (n.sodium_mg != null && n.sodium_mg <= 480) tags.push("lower_sodium");
  if (n.saturated_fat_g != null && n.saturated_fat_g <= 3) tags.push("lower_sat_fat");
  if (n.added_sugars_g != null && n.added_sugars_g <= 5) tags.push("low_added_sugar");
  if (n.protein_g != null && n.protein_g >= 20) tags.push("high_protein");
  if (n.fiber_g != null && n.fiber_g >= 5) tags.push("high_fiber");
  return { allergens: [...allergens].sort(), diet_flags: flags, tags };
}

export const TAG_LABELS = {
  gluten_free: "Gluten-free ingredients",
  dairy_free: "Dairy-free",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  lower_sodium: "Lower sodium",
  lower_sat_fat: "Lower saturated fat",
  low_added_sugar: "Low added sugar",
  high_protein: "High protein",
  high_fiber: "High fiber",
};

// Which tags speak to which health profile condition.
const CONDITION_TAGS = {
  hypertension: ["lower_sodium"],
  kidney_disease: ["lower_sodium"],
  heart_health: ["lower_sodium", "lower_sat_fat"],
  diabetes: ["low_added_sugar", "high_fiber"],
  celiac: ["gluten_free"],
  lactose_intolerance: ["dairy_free"],
};

/**
 * How a meal fits the user's profile.
 * @returns {{good: string[], warn: string[], conflicts: string[]}} labels for the card
 */
export function mealFit(meal, { conditions = [], allergens = [], diets = [] } = {}) {
  const tags = new Set(meal.tags || []);
  const good = new Set();
  const warn = new Set();
  const conflicts = new Set();

  for (const c of conditions) for (const t of CONDITION_TAGS[c] || []) if (tags.has(t)) good.add(TAG_LABELS[t]);
  for (const d of diets) {
    if ((meal.diet_flags || []).includes(d)) good.add(TAG_LABELS[d]);
    else conflicts.add(`Not ${DIETS.find((x) => x.key === d)?.label.toLowerCase() ?? d}`);
  }
  for (const a of allergens) {
    if ((meal.allergens || []).includes(a)) conflicts.add(`Contains ${ALLERGENS.find((x) => x.key === a)?.label.toLowerCase() ?? a}`);
  }

  if (conditions.length) {
    const ingredientsText = (meal.ingredients || []).map((i) => i.name).join(", ");
    const grams = meal.serving_size_g;
    const per100 = meal.nutrition && grams
      ? Object.fromEntries(Object.entries(meal.nutrition).map(([k, v]) => [k, typeof v === "number" ? (v * 100) / grams : v]))
      : null;
    const h = evaluateHealth(
      { title: meal.title, ingredients_text: ingredientsText, nutrition: per100, allergens: meal.allergens || [], labels: [] },
      conditions
    );
    for (const e of h.excluded) conflicts.add(e);
    for (const r of h.reasons) if (r.effect !== "exclude" && !(r.effect === "penalty" && r.points < 0)) warn.add(r.reason);
  }
  return { good: [...good], warn: [...warn].slice(0, 3), conflicts: [...conflicts] };
}

/**
 * Turns picked meals into grocery items in the same shape the Claude parser returns.
 * @param {{meal: object, servings: number}[]} picks
 */
export function expandMeals(picks) {
  const byKey = new Map();
  const pantry = new Set();
  for (const { meal, servings } of picks) {
    const factor = Math.max(0.25, servings / (meal.servings || 4));
    for (const ing of meal.ingredients || []) {
      if (ing.pantry) { pantry.add(ing.name.toLowerCase()); continue; }
      const key = ingredientKey(ing.name);
      const packs = packCount(ing, factor);
      const amount = scaledAmount(ing, factor);
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          name: ing.name, search_query: ing.search_query || ing.name, category: ing.aisle || "Other", kind: ing.kind || "packaged",
          quantity_text: "", pack_count: packs, from_meals: [meal.title],
          _packageUnit: Boolean(ing.unit && PACKAGE_UNITS.has(ing.unit)), _amounts: [{ ing, amount }],
        });
      } else {
        if (!existing.from_meals.includes(meal.title)) existing.from_meals.push(meal.title);
        // Same unit: add the amounts up ("12 carrots"); different units are listed ("1 cup + 2 cans").
        const same = existing._amounts.find((a) => a.ing.unit === ing.unit && a.amount != null && amount != null);
        if (same) same.amount += amount;
        else existing._amounts.push({ ing, amount });
        // Cans and jars add up; a bag of onions or a bottle of spice covers both meals.
        existing.pack_count = Math.min(24, existing._packageUnit ? existing.pack_count + packs : Math.max(existing.pack_count, packs));
      }
    }
  }
  for (const item of byKey.values()) {
    item.quantity_text = item._amounts.map((a) => formatAmount(a.amount, a.ing)).join(" + ");
    // Measured amounts (cups, tablespoons, pounds) let us pick a package that's big enough, not bigger.
    const need = needFromAmounts(item._amounts.map((a) => ({ amount: a.amount, unit: a.ing.unit })));
    item.need_ml = need?.ml ?? null;
    item.need_volume = need ? need.volume : null;
  }
  const items = [...byKey.values()].map(({ _packageUnit, _amounts, ...item }) => item);
  return { items, pantry_staples_assumed: [...pantry] };
}

/** Combines catalog items with free-text items; same-named items merge. */
export function mergeItemLists(catalogItems, textItems) {
  const out = catalogItems.map((i) => ({ ...i, from_meals: [...i.from_meals] }));
  const index = new Map(out.map((i, n) => [ingredientKey(i.name), n]));
  for (const t of textItems) {
    const n = index.get(ingredientKey(t.name));
    if (n == null) { index.set(ingredientKey(t.name), out.length); out.push(t); continue; }
    const target = out[n];
    target.pack_count = Math.min(24, target.pack_count + (t.pack_count || 1));
    target.quantity_text = `${target.quantity_text} + ${t.quantity_text}`;
    const extra = needFromText(t.quantity_text)?.ml;
    target.need_ml = target.need_ml != null && extra != null ? target.need_ml + extra : null;
    for (const m of t.from_meals || []) if (!target.from_meals.includes(m)) target.from_meals.push(m);
  }
  return out;
}

/** Builds a full meal record from ingredient text lines. */
export function buildMealRecord(m) {
  const ingredients = (m.ingredients || []).map((x) => (typeof x === "string" ? parseIngredient(x) : x)).filter((i) => i.name);
  const profile = mealProfile(ingredients, m.nutrition);
  return {
    slug: m.slug,
    origin: m.origin,
    title: m.title,
    category: isMealCategory(m.category) ? m.category : inferCategory(m.title, ingredients.map((i) => i.name)),
    description: m.description || null,
    servings: Math.max(1, Math.round(m.servings || 4)),
    serving_size_g: m.serving_size_g || null,
    ingredients,
    directions: m.directions || [],
    nutrition: m.nutrition || null,
    ...profile,
    source_name: m.source_name || null,
    source_url: m.source_url || null,
    credit: m.credit || null,
  };
}

