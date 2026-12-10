// Open Food Facts: free ingredient, nutrition and allergen data by barcode.
// Docs: https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/
import pLimit from "p-limit";
import { fetchJson } from "./limiter.js";

const offLimit = pLimit(3); // be polite to a free, volunteer-run API
const FIELDS = "code,product_name,brands,ingredients_text,ingredients_text_en,allergens_tags,traces_tags,nutriments,serving_size,labels_tags";

function barcodeCandidates(upc) {
  const digits = String(upc || "").replace(/\D/g, "");
  if (!digits) return [];
  const out = new Set([digits, digits.padStart(13, "0")]);
  if (digits.length === 11) out.add("0" + digits); // UPC missing its check-digit padding
  return [...out];
}

const num = (v) => (v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

export function mapNutrition(n = {}) {
  const sodiumG = num(n.sodium_100g) ?? (num(n.salt_100g) !== null ? num(n.salt_100g) / 2.5 : null);
  const out = {
    energy_kcal: num(n["energy-kcal_100g"]),
    sugars_g: num(n.sugars_100g),
    added_sugars_g: num(n["added-sugars_100g"]),
    sodium_mg: sodiumG === null ? null : Math.round(sodiumG * 1000),
    fat_g: num(n.fat_100g),
    saturated_fat_g: num(n["saturated-fat_100g"]),
    trans_fat_g: num(n["trans-fat_100g"]),
    carbs_g: num(n.carbohydrates_100g),
    fiber_g: num(n.fiber_100g),
    protein_g: num(n.proteins_100g),
    potassium_mg: num(n.potassium_100g) === null ? null : Math.round(num(n.potassium_100g) * 1000),
  };
  return Object.values(out).some((v) => v !== null) ? out : null;
}

function mapProduct(p) {
  if (!p) return null;
  return {
    off_code: p.code,
    title: p.product_name || null,
    brand: (p.brands || "").split(",")[0].trim() || null,
    ingredients_text: (p.ingredients_text_en || p.ingredients_text || "").trim() || null,
    allergen_tags: [...(p.allergens_tags || []), ...(p.traces_tags || [])],
    labels: p.labels_tags || [],
    nutrition: mapNutrition(p.nutriments),
  };
}

export async function lookupByUpc(upc) {
  for (const code of barcodeCandidates(upc)) {
    try {
      const data = await offLimit(() =>
        fetchJson(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`, { timeoutMs: 10000 })
      );
      if (data.status === 1 && data.product) return mapProduct(data.product);
    } catch (err) {
      if (!/HTTP 404/.test(err.message)) console.warn(`[off] ${code}: ${err.message}`);
    }
  }
  return null;
}

/**
 * Title search (used only when there is no UPC). Accepted only when the brand
 * matches, since a loose title match could describe a different product.
 */
export async function lookupByTitle(title, brand) {
  if (!brand) return null;
  try {
    const u = new URL("https://search.openfoodfacts.org/search");
    u.searchParams.set("q", `${brand} ${title}`.slice(0, 120));
    u.searchParams.set("page_size", "3");
    u.searchParams.set("fields", FIELDS);
    const data = await offLimit(() => fetchJson(u.toString(), { timeoutMs: 10000 }));
    const b = brand.toLowerCase();
    const hit = (data.hits || []).find((h) => String(h.brands || "").toLowerCase().includes(b));
    return hit ? mapProduct(hit) : null;
  } catch (err) {
    console.warn(`[off] title search failed: ${err.message}`);
    return null;
  }
}
