// The build-list pipeline: parse -> search -> vet -> rank, streamed per item.
// Retailer-neutral: everything store-specific lives behind retailers/.
import pLimit from "p-limit";
import { config, demoMode } from "./config.js";
import { parseList } from "./listParser.js";
import { searchProducts } from "./retailerService.js";
import { vetCandidates } from "./ingredientVetter.js";
import { banReasons, sanitizeBans } from "./banList.js";
import { dietConflicts, ALLERGENS, DIETS } from "./dietFilters.js";
import { evaluateHealth, sanitizeConditions } from "./healthProfiles.js";
import { getRetailer, DEFAULT_RETAILER } from "../retailers/index.js";
import { parsePackageSize, needFromText, packsToCover, isLiquid } from "./quantities.js";
import { sortCandidates } from "./productMatch.js";
import { getMealsBySlugs } from "./mealStore.js";
import { expandMeals, mergeItemLists } from "./mealCatalog.js";
import { isStoreBrand, saleSavings } from "../shared/savings.js";

const MAX_PICKED_MEALS = 21;

/** Picked meals from the visual picker: [{slug, servings}] */
function sanitizeMealPicks(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const p of arr) {
    const slug = String(p?.slug || "");
    if (!/^[a-z0-9-]{1,140}$/.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, servings: Math.max(1, Math.min(24, Math.round(Number(p.servings) || 4))) });
  }
  return out.slice(0, MAX_PICKED_MEALS);
}

const pickKeys = (arr, allowed) => (Array.isArray(arr) ? arr.filter((k) => allowed.some((a) => a.key === k)) : []);

export function validateBuildRequest(b = {}) {
  const rawInput = String(b.rawInput || "").trim();
  const meals = sanitizeMealPicks(b.meals);
  if (!rawInput && !meals.length) return { error: "Please pick a meal or enter some grocery items." };
  if (rawInput.length > 4000) return { error: "That list is too long. Please keep it under 4,000 characters." };
  const prefs = validatePrefs(b);
  return prefs.error ? prefs : { value: { rawInput, meals, ...prefs.value } };
}

/** Store, budget and filter settings shared by every request. */
export function validatePrefs(b = {}) {
  let retailer;
  try { retailer = getRetailer(b.retailer || DEFAULT_RETAILER).id; } catch (e) { return { error: e.message }; }
  const storeId = /^\d{1,8}$/.test(String(b.storeId || "")) ? String(b.storeId) : undefined;
  const budget = Math.max(0, Math.min(100, Number.isFinite(Number(b.budget)) ? Number(b.budget) : 70));
  return {
    value: {
      retailer, storeId, budget,
      bans: sanitizeBans(b.bans),
      avoidAllergens: pickKeys(b.allergens, ALLERGENS),
      diets: pickKeys(b.diets, DIETS),
      conditions: sanitizeConditions(b.conditions),
    },
  };
}

const RECENT_REFORMULATION_DAYS = 90;

function toCard(candidate, vetted, health, prefs) {
  const reformulatedRecently = vetted?.reformulated_at &&
    Date.now() - new Date(vetted.reformulated_at).getTime() < RECENT_REFORMULATION_DAYS * 864e5;
  const base = vetted?.health_score ?? null;
  return {
    retailer: candidate.retailer,
    item_id: candidate.item_id,
    title: candidate.title,
    brand: vetted?.brand ?? null,
    price: candidate.price,
    was_price: saleSavings(candidate) > 0 ? candidate.was_price : null,
    store_brand: isStoreBrand({ brand: vetted?.brand, title: candidate.title }),
    price_per_unit: candidate.price_per_unit,
    thumbnail: candidate.thumbnail,
    url: candidate.url,
    vetting_status: vetted ? vetted.vetting_status : "whole_food",
    ingredients_text: vetted?.ingredients_text ?? null,
    ingredients_source: vetted?.ingredients_source ?? null,
    health_score: base,
    personal_score: base == null ? null : Math.max(1, Math.min(10, base - health.penalty)),
    win_reason: vetted?.win_reason ?? null,
    reformulated_note: reformulatedRecently ? vetted.reformulated_note : null,
    health_notes: health.reasons.filter((r) => r.effect !== "exclude"),
    nutrition: vetted?.nutrition ?? null,
    allergens: vetted?.allergens ?? [],
    demo: Boolean(candidate.demo),
    // Ban-list hits can be relaxed when nothing clean is in stock; allergen,
    // diet and health exclusions never are.
    _soft: banReasons(vetted?.detected_additives, prefs.bans).map((a) => `Contains ${a}`),
    _hard: [...(vetted ? dietConflicts(vetted, prefs) : []), ...health.excluded],
  };
}

/** Sort key mixing health and price. budget 100 = cleanest, 0 = cheapest. */
function rank(cards, budget) {
  const prices = cards.map((c) => c.price).filter((p) => typeof p === "number" && p > 0);
  const min = prices.length ? Math.min(...prices) : null;
  const w = budget / 100;
  const value = (c) => {
    const cheap = min && typeof c.price === "number" && c.price > 0 ? min / c.price : 0.5; // 1 = cheapest
    const health = (c.personal_score ?? 7) / 10; // whole foods have no label score
    const penalties = c.health_notes.filter((n) => n.effect === "penalty").length;
    return w * health + (1 - w) * cheap - (c.personal_score == null ? penalties * 0.1 : 0);
  };
  const tier = (c) => (c.vetting_status === "unverified" ? 1 : 0); // unverified always ranks last
  return [...cards].sort((a, b) => tier(a) - tier(b) || value(b) - value(a));
}

const MAX_VETTING_ROUNDS = 3;

/**
 * Buy what the recipe needs. Labels each card with its package size and how
 * many packages cover the need. Among clean options within 1 point of the
 * healthiest, the cheapest way to cover the need wins; the budget-slider
 * order (the incoming order) breaks ties.
 */
export function sizeToNeed(cards, item, { reorder = true } = {}) {
  const need = item.need_ml ? { ml: item.need_ml, volume: item.need_volume !== false } : needFromText(item.quantity_text);
  const labeled = cards.map((c) => {
    const size = parsePackageSize(c.title);
    const packs = need && size?.ml ? packsToCover(need, size, { liquid: isLiquid(item.name) }) : null;
    return {
      ...c,
      package_size: size?.text ?? null,
      size_ml: size?.ml ?? null, // for "same amount for less" comparisons
      need_text: need ? item.quantity_text : null,
      suggested_qty: packs,
      cost_for_need: packs && typeof c.price === "number" ? Math.round(c.price * packs * 100) / 100 : null,
    };
  });
  if (!need || !reorder) return labeled;
  const scores = labeled.map((c) => c.personal_score).filter((s) => s != null);
  const best = scores.length ? Math.max(...scores) : null;
  const healthyEnough = (c) => best == null || c.personal_score == null || c.personal_score >= best - 1;
  const order = new Map(labeled.map((c, i) => [c.item_id, i]));
  const sized = labeled.filter((c) => c.cost_for_need != null && healthyEnough(c))
    .sort((a, b) => a.cost_for_need - b.cost_for_need || order.get(a.item_id) - order.get(b.item_id));
  if (!sized.length) return labeled;
  return [sized[0], ...labeled.filter((c) => c.item_id !== sized[0].item_id)];
}
const KINDS = new Set(["whole_food", "packaged"]);

/** Validates a "Find another" request for one item. */
export function validateFindRequest(b = {}) {
  const prefs = validatePrefs(b);
  if (prefs.error) return prefs;
  const it = b.item || {};
  const clean = (v, max) => String(v || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
  const item = {
    key: clean(it.key, 20) || "i0",
    name: clean(it.name, 120),
    search_query: clean(it.search_query, 120),
    kind: KINDS.has(it.kind) ? it.kind : "packaged",
    category: clean(it.category, 40),
    quantity_text: clean(it.quantity_text, 120),
    need_ml: Number.isFinite(Number(it.need_ml)) && Number(it.need_ml) > 0 ? Number(it.need_ml) : null,
    need_volume: it.need_volume !== false,
  };
  const query = clean(b.query, 120);
  if (!item.name && !item.search_query && !query) return { error: "Which item should we look for?" };
  const excludeIds = Array.isArray(b.excludeIds) ? b.excludeIds.map(String).filter((x) => /^[\w-]{1,40}$/.test(x)).slice(0, 60) : [];
  return { value: { prefs: prefs.value, item, query, excludeIds } };
}

/**
 * Finds the best in-stock options for one grocery item.
 * @param {object} opts
 * @param {string} [opts.query]       Search phrase override ("Find another")
 * @param {string[]} [opts.excludeIds] Items already shown, skipped when finding another
 */
export async function evaluateItem(item, prefs, { query, excludeIds = [], isClosed = () => false } = {}) {
  const searchQuery = (query || item.search_query || item.name).trim();
  const base = { type: "item_result", key: item.key, search_query: searchQuery };
  const exclude = new Set(excludeIds.map(String));

  let results = await searchProducts(prefs.retailer, searchQuery, prefs.storeId);
  // "Find another" past everything on the first page: read the second page.
  if (exclude.size && results.filter((r) => !exclude.has(r.item_id)).length < config.candidatesToVet) {
    const more = await searchProducts(prefs.retailer, searchQuery, prefs.storeId, 2).catch(() => []);
    const seen = new Set(results.map((r) => r.item_id));
    results = [...results, ...more.filter((r) => !seen.has(r.item_id))];
  }
  results = results.filter((r) => !exclude.has(r.item_id));

  const outOfStock = results.filter((r) => !r.in_stock).map((r) => ({ title: r.title, url: r.url }));
  const inStock = results.filter((r) => r.in_stock);
  const empty = { pick: null, backups: [], alternatives: [], rejected: [], out_of_stock: outOfStock.slice(0, 4) };
  if (!results.length) return { ...base, ...empty, status: "no_results" };
  if (!inStock.length) return { ...base, ...empty, status: "out_of_stock" };

  // Right form first (raw chicken, fresh broccoli, dry rice), cheapest ways to
  // cover the need at the front. Other forms only fill in when none match.
  const forms = sortCandidates(inStock, item, query);
  const ordered = [...forms.match, ...forms.mismatch];
  const accepted = [];
  const relaxed = []; // in stock, but blocked by the ban list or the wrong form
  const rejected = forms.excluded.map((r) => ({ title: r.title, url: r.url, reasons: [`${r.form_issue}, recipe needs raw`] }));
  if (!ordered.length) {
    return { ...base, ...empty, status: "no_clean_match", rejected: rejected.slice(0, 4), out_of_stock: outOfStock.slice(0, 4), has_more: false };
  }
  let vettedCount = 0;
  for (let round = 0; round < MAX_VETTING_ROUNDS && accepted.length === 0; round++) {
    if (isClosed()) return null;
    // Whole foods have no label to look up, so every result is checked at once.
    const size = item.kind === "packaged" ? config.candidatesToVet : ordered.length;
    const batch = ordered.slice(vettedCount, vettedCount + size);
    if (!batch.length) break;
    vettedCount += batch.length;
    const vetted = item.kind === "packaged" ? await vetCandidates(prefs.retailer, batch, { storeId: prefs.storeId }) : new Map();
    for (const c of batch) {
      const v = vetted.get(c.item_id);
      if (v?._available === false) { outOfStock.push({ title: c.title, url: c.url }); continue; }
      const health = evaluateHealth({ ...(v || {}), title: c.title }, prefs.conditions);
      const { _soft, _hard, ...card } = toCard(c, v, health, prefs);
      if (_hard.length) rejected.push({ title: c.title, url: c.url, reasons: [..._hard, ..._soft] });
      else if (c.form_issue) relaxed.push({ ...card, compromise: [`${c.form_issue}, recipe calls for ${item.name}`, ..._soft].join("; ") });
      else if (_soft.length) { relaxed.push({ ...card, compromise: _soft.join("; ") }); rejected.push({ title: c.title, url: c.url, reasons: _soft }); }
      else if (card.vetting_status === "unverified") relaxed.push({ ...card, compromise: "Ingredients could not be checked" });
      else accepted.push(card);
    }
    if (item.kind !== "packaged") break;
  }

  const ranked = sizeToNeed(rank(accepted, prefs.budget), item);
  const stockNote = outOfStock.length ? { out_of_stock: outOfStock.slice(0, 4) } : { out_of_stock: [] };
  if (ranked.length) {
    return { ...base, status: "ok", pick: ranked[0], backups: ranked.slice(1, 3), alternatives: [], rejected: rejected.slice(0, 4), ...stockNote, has_more: ordered.length > vettedCount };
  }
  // Nothing passed. Offer less-strict in-stock options, each labeled with why.
  return {
    ...base,
    status: outOfStock.length ? "out_of_stock" : "no_clean_match",
    pick: null,
    backups: [],
    // Products that only fail the ban list come before unverified labels.
    alternatives: sizeToNeed([
      ...rank(relaxed.filter((c) => c.vetting_status !== "unverified"), prefs.budget),
      ...rank(relaxed.filter((c) => c.vetting_status === "unverified"), prefs.budget),
    ], item, { reorder: false }).slice(0, 3),
    rejected: rejected.slice(0, 4),
    ...stockNote,
    has_more: ordered.length > vettedCount,
  };
}

async function processItem(item, prefs, send, isClosed) {
  const result = await evaluateItem(item, prefs, { isClosed });
  if (result) send(result);
}

async function expandPickedMeals(picks) {
  if (!picks.length) return { items: [], pantry_staples_assumed: [], meals: [] };
  const found = await getMealsBySlugs(picks.map((p) => p.slug));
  const resolved = picks.filter((p) => found.has(p.slug)).map((p) => ({ meal: found.get(p.slug), servings: p.servings }));
  const out = expandMeals(resolved);
  return {
    ...out,
    meals: resolved.map(({ meal, servings }) => ({ slug: meal.slug, title: meal.title, servings, credit: meal.credit, source_url: meal.source_url })),
  };
}

export async function runPipeline(prefs, send, isClosed = () => false) {
  const started = Date.now();
  const retailer = getRetailer(prefs.retailer);
  send({ type: "meta", retailer: { id: retailer.id, name: retailer.name }, storeId: prefs.storeId || null, demoMode: demoMode() });

  // Picked meals carry their own ingredient lists, so only free text goes to Claude.
  const picked = await expandPickedMeals(prefs.meals || []);
  const parsed = prefs.rawInput
    ? await parseList(prefs.rawInput, { diet: prefs.diets })
    : { items: [], pantry_staples_assumed: [], parser: "catalog" };
  const items = mergeItemLists(picked.items, parsed.items)
    .slice(0, config.maxItemsPerList)
    .map((it, i) => ({ ...it, key: `i${i}` }));
  const pantry = [...new Set([...picked.pantry_staples_assumed, ...parsed.pantry_staples_assumed])];
  send({ type: "items", parser: parsed.parser, pantry_staples_assumed: pantry, meals: picked.meals, items });

  const limit = pLimit(config.itemConcurrency);
  await Promise.all(
    items.map((item) =>
      limit(async () => {
        if (isClosed()) return;
        try {
          await processItem(item, prefs, send, isClosed);
        } catch (err) {
          console.error(`[pipeline] ${item.name}:`, err.message);
          send({ type: "item_result", key: item.key, status: "error", error: "Could not check this item.", pick: null, backups: [], alternatives: [], rejected: [], out_of_stock: [] });
        }
      })
    )
  );
  send({ type: "done", elapsed_ms: Date.now() - started });
}
