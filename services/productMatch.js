// Does a store product match the form the recipe asks for?
//
// Store searches mix forms together: "chicken breast" returns raw breasts, deli
// slices and frozen nuggets; "broccoli" returns fresh heads and frozen bags;
// "jasmine rice" returns dry bags and microwave pouches. A form word in the
// product title that the recipe didn't ask for is a mismatch. Recipes that do
// ask for it ("1 bag frozen corn", "smoked sausage") still match.
import { parsePackageSize, packsToCover, needFromText, isLiquid } from "./quantities.js";

const FORMS = [
  { id: "frozen", label: "Frozen", re: /\bfrozen\b/i, scope: ["meat", "produce"] },
  { id: "canned", label: "Canned", re: /\bcanned\b/i, scope: ["meat", "produce"] },
  { id: "dried", label: "Dried", re: /\b(dried|dehydrated|freeze[- ]dried)\b/i, scope: ["produce"] },
  { id: "deli", label: "Deli or lunch meat", re: /\b(deli|lunch\s?meat|lunchmeat|cold cuts?|shaved|luncheon|carving board)\b/i, scope: ["meat"], hard: true },
  { id: "sliced", label: "Sliced", re: /\bsliced\b/i, scope: ["meat"] },
  {
    id: "cooked", label: "Already cooked or breaded", scope: ["meat"], hard: true,
    re: /\b(fully cooked|pre-?cooked|cooked|grilled|rotisserie|roasted|smoked|breaded|battered|crispy|nuggets?|popcorn|fritters|patties|meatballs|jerky)\b/i,
  },
  { id: "seasoned", label: "Seasoned or marinated", re: /\b(seasoned|marinated|flavou?red|teriyaki|bbq|buffalo|lemon pepper)\b/i, scope: ["meat"] },
  {
    id: "instant", label: "Microwave or instant",
    re: /\b(microwav\w*|ready rice|instant|minute|90[- ]?second|ready to (heat|serve|eat)|heat (&|and) serve|steam(able|ers?|fresh|-in-bag| in bag)|rice cups?)\b/i,
  },
  { id: "meal", label: "Meal kit or side dish", re: /\b(meal kit|kit|dinner|entree|side dish|bowls?|fried rice|pilaf|rice mix|stir[- ]fry mix|casserole|soup)\b/i },
  { id: "snack", label: "Snack", re: /\b(snacks?|chips|crisps|bites)\b/i },
];

const MEAT = /\b(chicken|beef|steak|sirloin|pork|turkey|lamb|salmon|tilapia|cod|shrimp|fish)\b/i;
const NOT_RAW_MEAT = /\b(broth|stock|bouillon|sauce|seasoning|soup|gravy)\b/i;
// Sold sliced, smoked or precooked by nature, so deli and cooked rules don't apply.
const CURED = /\b(bacon|ham|prosciutto|salami|pepperoni|pastrami|corned|sausages?|kielbasa|andouille|hot dogs?|franks|meatballs|chorizo|deli|lunch|rotisserie)\b/i;

function scopeOf(item) {
  const name = item.name || "";
  if (CURED.test(name)) return "other";
  if (item.category === "Meat & Seafood" || (MEAT.test(name) && !NOT_RAW_MEAT.test(name))) return "meat";
  if (item.category === "Produce") return "produce";
  return "other";
}

/**
 * Which forms in the product title the recipe didn't ask for.
 * @param {string} title  Store product title
 * @param {{name: string, category?: string}} item
 * @param {string} [extra] Words the shopper typed (Find another), also allowed
 * @returns {{id, label, hard}[]}
 */
export function formMismatches(title, item, extra = "") {
  const wanted = `${item.name || ""} ${item.search_query || ""} ${extra}`;
  const scope = scopeOf(item);
  return FORMS.filter((f) => (!f.scope || f.scope.includes(scope)) && f.re.test(title || "") && !f.re.test(wanted))
    .map((f) => ({ id: f.id, label: f.label, hard: Boolean(f.hard && scope === "meat") }));
}

export function needOf(item) {
  if (item.need_ml) return { ml: item.need_ml, volume: item.need_volume !== false };
  return needFromText(item.quantity_text);
}

/** Price to cover the recipe's need, from the title's package size. Null when unknown. */
export function estimatedCost(product, item, need = needOf(item)) {
  if (!need || typeof product.price !== "number") return null;
  const size = parsePackageSize(product.title);
  if (!size?.ml) return null;
  const packs = packsToCover(need, size, { liquid: isLiquid(item.name) });
  return packs ? product.price * packs : null;
}

/**
 * Sorts in-stock search results before ingredient checks.
 * - match:    the form the recipe asks for. The two cheapest ways to cover the
 *             need go first, so small bottles get checked, then search order.
 * - mismatch: another form (frozen for fresh, microwave for dry). Offered only
 *             as a labeled compromise when nothing matches.
 * - excluded: deli or cooked meat when the recipe needs raw. Never offered.
 */
export function sortCandidates(results, item, extra = "") {
  const match = [], mismatch = [], excluded = [];
  for (const r of results) {
    const m = formMismatches(r.title, item, extra);
    if (m.some((x) => x.hard)) excluded.push({ ...r, form_issue: m.filter((x) => x.hard).map((x) => x.label).join(", ") });
    else if (m.length) mismatch.push({ ...r, form_issue: m.map((x) => x.label).join(", ") });
    else match.push(r);
  }
  const need = needOf(item);
  const cheapest = need
    ? match.map((r) => ({ r, cost: estimatedCost(r, item, need) })).filter((x) => x.cost != null)
      .sort((a, b) => a.cost - b.cost).slice(0, 2).map((x) => x.r)
    : [];
  const first = new Set(cheapest.map((r) => r.item_id));
  return {
    match: [...cheapest, ...match.filter((r) => !first.has(r.item_id))],
    mismatch,
    excluded,
  };
}
