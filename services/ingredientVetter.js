// Step C: self-updating ingredient vetting with a 60-day cache.
import { createHash } from "node:crypto";
import { query } from "../db/index.js";
import { config } from "./config.js";
import { getProductDetails } from "./retailerService.js";
import { lookupByUpc, lookupByTitle } from "./openFoodFacts.js";
import { detectAdditives, normalizeIngredients } from "./banList.js";
import { detectAllergens, dietFlags } from "./dietFilters.js";
import { scoreProducts } from "./claude.js";
import { heuristicScore } from "./scoring.js";

export const hashIngredients = (text) =>
  text ? createHash("sha256").update(normalizeIngredients(text).replace(/[^a-z0-9,]/g, "")).digest("hex") : null;

const COLUMNS = `retailer, retailer_item_id, product_ref, upc, title, brand, ingredients_text, ingredients_hash,
  ingredients_source, vetting_status, detected_additives, allergens, diet_flags, labels, nutrition, health_score,
  win_reason, reformulated_note, reformulated_at, recheck_hint, last_vetted_at`;

/** Explains what changed between two recipes, for the "Newly Reformulated" badge. */
export function describeReformulation(oldAdditives = [], newAdditives = []) {
  const removed = oldAdditives.filter((a) => !newAdditives.includes(a)).map((a) => a.split(":").slice(1).join(":"));
  const added = newAdditives.filter((a) => !oldAdditives.includes(a)).map((a) => a.split(":").slice(1).join(":"));
  if (removed.length && !added.length) return `Dropped ${removed.join(", ")}`;
  if (added.length && !removed.length) return `Now contains ${added.join(", ")}`;
  if (removed.length || added.length) return `Recipe changed: dropped ${removed.join(", ")}; added ${added.join(", ")}`;
  return "Recipe updated";
}

async function loadRows(retailer, ids) {
  if (!ids.length) return new Map();
  const r = await query(`SELECT * FROM vetted_products WHERE retailer = $1 AND retailer_item_id = ANY($2)`, [retailer, ids]);
  return new Map(r.rows.map((row) => [row.retailer_item_id, row]));
}

const isFresh = (row) => row && Date.now() - new Date(row.last_vetted_at).getTime() < config.vettingTtlDays * 864e5;

/** A fresh vetting of the same UPC at another retailer, if one exists. */
async function findByUpc(upc, retailer) {
  if (!upc) return null;
  const r = await query(
    `SELECT * FROM vetted_products WHERE upc = $1 AND retailer <> $2
       AND last_vetted_at > NOW() - make_interval(days => $3) AND vetting_status = 'verified'
     ORDER BY last_vetted_at DESC LIMIT 1`,
    [upc, retailer, config.vettingTtlDays]
  );
  return r.rows[0] || null;
}

/** Gathers label data for one product from the retailer, other retailers, then Open Food Facts. */
async function gatherLabel(retailer, item, storeId) {
  const details = (await getProductDetails(retailer, item, storeId)) || {};
  const label = {
    available: details.available !== false,
    upc: details.upc || null,
    brand: details.brand || null,
    ingredients_text: details.ingredients_text || null,
    ingredients_source: details.ingredients_text ? retailer : null,
    nutrition: null,
    allergen_tags: [],
  };

  const shared = await findByUpc(label.upc, retailer);
  if (shared && !label.ingredients_text) {
    return { ...label, brand: label.brand || shared.brand, ingredients_text: shared.ingredients_text,
      ingredients_source: shared.ingredients_source, nutrition: shared.nutrition, labels: shared.labels, allergens_from_shared: shared.allergens };
  }

  // Open Food Facts adds nutrition and allergen tags, and fills in missing ingredients.
  const off = label.upc ? await lookupByUpc(label.upc) : await lookupByTitle(item.title, label.brand);
  if (off) {
    label.nutrition = off.nutrition;
    label.allergen_tags = off.allergen_tags;
    label.labels = off.labels;
    label.brand ||= off.brand;
    if (!label.ingredients_text && off.ingredients_text) {
      label.ingredients_text = off.ingredients_text;
      label.ingredients_source = "openfoodfacts";
    }
  }
  return label;
}

/**
 * Vets packaged candidates for one grocery item. Returns a Map of item_id to
 * the vetted row. Cached rows younger than 60 days are reused.
 */
export async function vetCandidates(retailer, candidates, { storeId } = {}) {
  const ids = candidates.map((c) => c.item_id);
  const existing = await loadRows(retailer, ids);
  const result = new Map();
  const toScore = [];
  const fresh = [];

  await Promise.all(
    candidates.map(async (item) => {
      const prev = existing.get(item.item_id);
      if (isFresh(prev)) return result.set(item.item_id, prev);

      const label = await gatherLabel(retailer, item, storeId);
      // A failed lookup must not wipe out a good label we already have; retry later.
      if (!label.ingredients_text && prev?.vetting_status === "verified") return result.set(item.item_id, { ...prev, _available: label.available });
      const hash = hashIngredients(label.ingredients_text);
      const additives = detectAdditives(label.ingredients_text);
      const allergens = label.allergens_from_shared || detectAllergens(label.ingredients_text, label.allergen_tags);

      let reformulated_note = prev?.reformulated_note ?? null;
      let reformulated_at = prev?.reformulated_at ?? null;
      if (prev?.ingredients_hash && hash && prev.ingredients_hash !== hash) {
        reformulated_note = describeReformulation(prev.detected_additives, additives);
        reformulated_at = new Date();
      }

      const row = {
        retailer, retailer_item_id: item.item_id, product_ref: item.product_ref || null,
        upc: label.upc, title: item.title, brand: label.brand,
        ingredients_text: label.ingredients_text, ingredients_hash: hash,
        ingredients_source: label.ingredients_source || "none",
        vetting_status: label.ingredients_text ? "verified" : "unverified",
        detected_additives: additives, allergens,
        diet_flags: dietFlags(label.ingredients_text, allergens),
        nutrition: label.nutrition, labels: label.labels || [],
        health_score: prev?.ingredients_hash === hash ? prev.health_score : null,
        win_reason: prev?.ingredients_hash === hash ? prev.win_reason : null,
        reformulated_note, reformulated_at, recheck_hint: null, last_vetted_at: new Date(),
        _available: label.available, // live stock at the chosen store; not cached
      };
      if (row.health_score == null) toScore.push(row);
      fresh.push(row);
      result.set(item.item_id, row);
    })
  );

  await scoreRows(toScore);
  await Promise.all(fresh.map(upsert));
  return result;
}

/** Scores clean rows with one batched Claude call; rule-based fallback otherwise. */
async function scoreRows(rows) {
  if (!rows.length) return;
  if (config.hasClaude) {
    try {
      const scores = await scoreProducts(rows.map((r) => ({
        item_id: r.retailer_item_id, title: r.title, ingredients_text: r.ingredients_text, nutrition: r.nutrition,
      })));
      const byId = new Map(scores.map((s) => [s.item_id, s]));
      for (const r of rows) {
        const s = byId.get(r.retailer_item_id);
        if (s) Object.assign(r, { health_score: s.health_score, win_reason: s.win_reason });
      }
    } catch (err) {
      console.warn("[vetter] Claude scoring failed, using rules:", err.message);
    }
  }
  for (const r of rows) if (r.health_score == null) Object.assign(r, heuristicScore(r));
}

async function upsert(r) {
  await query(
    `INSERT INTO vetted_products (${COLUMNS})
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
     ON CONFLICT (retailer, retailer_item_id) DO UPDATE SET
       product_ref = EXCLUDED.product_ref, upc = EXCLUDED.upc, title = EXCLUDED.title, brand = EXCLUDED.brand,
       ingredients_text = EXCLUDED.ingredients_text, ingredients_hash = EXCLUDED.ingredients_hash,
       ingredients_source = EXCLUDED.ingredients_source, vetting_status = EXCLUDED.vetting_status,
       detected_additives = EXCLUDED.detected_additives, allergens = EXCLUDED.allergens,
       diet_flags = EXCLUDED.diet_flags, labels = EXCLUDED.labels, nutrition = EXCLUDED.nutrition, health_score = EXCLUDED.health_score,
       win_reason = EXCLUDED.win_reason, reformulated_note = EXCLUDED.reformulated_note,
       reformulated_at = EXCLUDED.reformulated_at, recheck_hint = NULL, last_vetted_at = NOW()`,
    [r.retailer, r.retailer_item_id, r.product_ref, r.upc, r.title, r.brand, r.ingredients_text, r.ingredients_hash,
     r.ingredients_source, r.vetting_status, r.detected_additives, r.allergens, r.diet_flags, r.labels,
     r.nutrition ? JSON.stringify(r.nutrition) : null, r.health_score, r.win_reason, r.reformulated_note,
     r.reformulated_at, r.recheck_hint, r.last_vetted_at]
  );
}

/** "Label Changed?" button: expire the cache row so the next search re-vets it. */
export async function expireProduct(retailer, itemId) {
  const r = await query(
    `UPDATE vetted_products SET last_vetted_at = NOW() - INTERVAL '1000 days' WHERE retailer = $1 AND retailer_item_id = $2`,
    [retailer, itemId]
  );
  return r.rowCount > 0;
}
