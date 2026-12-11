// Money-saving helpers shared by the server and the browser. Pure functions only.

// Walmart's own brands. Usually the cheapest clean option on the shelf.
const STORE_BRANDS = /\b(great value|marketside|freshness guaranteed|sam'?s choice|bettergoods|parent'?s choice)\b/i;

export const money = (n) => Math.round(n * 100) / 100;

/** True for a store's own brand (Great Value, Marketside, ...). */
export const isStoreBrand = (card) => STORE_BRANDS.test(`${card?.brand || ""} ${card?.title || ""}`);

/** Dollars off per package when the store shows a higher "was" price. */
export function saleSavings(card) {
  const { price, was_price: was } = card || {};
  if (typeof price !== "number" || typeof was !== "number" || price <= 0 || was <= price) return 0;
  return money(was - price);
}

/** Sale savings across the cart: [{card, qty}] */
export const cartSaleSavings = (cartItems) =>
  money(cartItems.reduce((sum, c) => sum + saleSavings(c.card) * (c.qty || 1), 0));

const MIN_SAVE = 0.5;   // dollars
const MIN_SHARE = 0.1;  // 10% of what the current pick costs
const MAX_SIZE_GAP = 0.25; // per-ounce comparisons only between packages within 25% in size

/**
 * A cheaper clean option that covers the same need, if one saves enough to be
 * worth a tap. Compares the cost to cover the recipe when both cards know it,
 * otherwise the price per ounce between similar-size packages. Options with a
 * compromise, or more than 1 point less healthy, are never suggested.
 * @returns {{card: object, save: number, basis: "need"|"amount"} | null}
 */
export function cheaperSwap(current, qty, options) {
  if (!current || typeof current.price !== "number") return null;
  const n = Math.max(1, qty || 1);
  const healthyEnough = (o) => current.personal_score == null || o.personal_score == null || o.personal_score >= current.personal_score - 1;
  let best = null;
  for (const o of options || []) {
    if (!o || o.item_id === current.item_id || o.compromise || o.vetting_status === "unverified") continue;
    if (typeof o.price !== "number" || o.price <= 0 || !healthyEnough(o)) continue;
    let save = null;
    let basis = null;
    let base = null;
    if (current.cost_for_need != null && o.cost_for_need != null) {
      base = current.cost_for_need;
      save = current.cost_for_need - o.cost_for_need;
      basis = "need";
    } else if (current.size_ml && o.size_ml && Math.abs(o.size_ml / current.size_ml - 1) <= MAX_SIZE_GAP) {
      // Only similar sizes: a bigger package is not a saving if the extra goes to waste.
      base = current.price * n;
      save = (current.price / current.size_ml - o.price / o.size_ml) * current.size_ml * n;
      basis = "amount";
    }
    if (save == null || save < MIN_SAVE || save < base * MIN_SHARE) continue;
    if (!best || save > best.save) best = { card: o, save: money(save), basis };
  }
  return best;
}

/** Lowercase, singular-ish key so "Carrots" and "carrot" match. */
export const pantryKey = (name) =>
  String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()
    .replace(/(?<=[a-z]{2})ies$/, "y").replace(/(?<=[a-z]{2})oes$/, "o").replace(/(?<=[a-z]{2}[^s])s$/, "");

/** How many of a meal's ingredients are already in the picked meals. */
export function sharedIngredients(meal, pickedMeals) {
  const have = new Set(pickedMeals.flatMap((m) => (m.ingredient_names || []).map(pantryKey)));
  return [...new Set((meal.ingredient_names || []).map(pantryKey))].filter((k) => k && have.has(k)).length;
}
