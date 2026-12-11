// Walmart network calls through SerpApi. No database access here; caching is
// done by the core (services/retailerService.js) so every retailer gets it.
// Docs: https://serpapi.com/walmart-search-api, https://serpapi.com/walmart-product-api
import { config } from "../../services/config.js";
import { serpLimit, fetchJson } from "../../services/limiter.js";

const SERPAPI = "https://serpapi.com/search.json";

function serpUrl(params) {
  const u = new URL(SERPAPI);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, v);
  u.searchParams.set("api_key", config.serpApiKey);
  return u.toString();
}

function mapSearchResult(r) {
  return {
    item_id: String(r.us_item_id ?? ""),
    product_ref: r.product_id ?? null, // Walmart's product_id is faster for the product endpoint
    title: r.title ?? "",
    price: r.primary_offer?.offer_price ?? null,
    // Higher "was" price when the item is on Rollback or sale.
    was_price: r.primary_offer?.was_price ?? null,
    price_per_unit: r.price_per_unit ? `${r.price_per_unit.amount} / ${r.price_per_unit.unit}` : null,
    thumbnail: r.thumbnail ?? null,
    url: r.product_page_url || `https://www.walmart.com/ip/${r.us_item_id}`,
    sponsored: Boolean(r.sponsored),
    in_stock: !r.out_of_stock,
    rating: r.rating ?? null,
    _seller: r.seller_name ?? null,
  };
}

export async function search(searchQuery, { storeId, limit, page }) {
  const data = await serpLimit(() => fetchJson(serpUrl({ engine: "walmart", query: searchQuery, store_id: storeId, page: page > 1 ? page : undefined })));
  return (data.organic_results || [])
    .map(mapSearchResult)
    // Third-party marketplace sellers aren't on the local shelf. Out-of-stock
    // items are kept (flagged) so the app can say what's missing.
    .filter((r) => r.item_id && (!r._seller || /walmart/i.test(r._seller)))
    .slice(0, limit)
    .map(({ _seller, ...r }) => r);
}

export async function getProductDetails({ item_id, product_ref }, { storeId }) {
  const data = await serpLimit(() =>
    fetchJson(serpUrl({ engine: "walmart_product", product_id: product_ref || item_id, store_id: storeId }))
  );
  const p = data.product_result || {};
  const spec = Object.fromEntries((p.specification_highlights || []).map((s) => [String(s.key || "").toLowerCase(), s.value]));
  // With a store, the item must be buyable there: pickup, delivery or in stock.
  const local = [p.pickup_option?.available, p.delivery_option?.available].filter((v) => typeof v === "boolean");
  const available = p.in_stock !== false && (!storeId || !local.length || local.some(Boolean));
  return {
    available,
    upc: p.upc ? String(p.upc) : null,
    brand: p.brand || spec.brand || p.manufacturer || null,
    ingredients_text: typeof p.ingredients === "string" && p.ingredients.trim() ? p.ingredients.trim() : null,
  };
}

const STORE_LINK = /walmart\.com\/store\/(\d{1,6})(?:-([a-z0-9-]+))?/i;

/** "cleveland-ga" -> "Cleveland, GA" */
function slugToPlace(slug = "") {
  const parts = slug.split("-").filter(Boolean);
  if (parts.length < 2) return "";
  const state = parts.pop().toUpperCase();
  return `${parts.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")}, ${state}`;
}

/** Stores from a SerpApi Google Maps response (a list, or a single place). */
export function storesFromMaps(data) {
  const places = [...(data?.local_results || []), ...(data?.place_results ? [data.place_results] : [])];
  return places
    .filter((r) => /walmart/i.test(r.title || ""))
    .map((r) => {
      const m = STORE_LINK.exec([r.website, r.links?.website, r.link].filter(Boolean).join(" "));
      return m && { store_id: m[1], name: r.title || "Walmart", address: r.address || slugToPlace(m[2]) };
    })
    .filter(Boolean);
}

/** Stores from a SerpApi Google web search for walmart.com/store pages. */
export function storesFromWeb(data) {
  return (data?.organic_results || [])
    .map((r) => {
      const m = STORE_LINK.exec(r.link || "");
      if (!m) return null;
      const place = slugToPlace(m[2]);
      return { store_id: m[1], name: place ? `Walmart (${place})` : r.title || "Walmart", address: place };
    })
    .filter(Boolean);
}

const dedupe = (stores) => {
  const seen = new Set();
  return stores.filter((s) => !seen.has(s.store_id) && seen.add(s.store_id));
};

/**
 * SerpApi's Walmart engine filters by store_id, not ZIP, so we turn a ZIP into
 * nearby store numbers. First Google Maps (store number read from each
 * listing's walmart.com/store/{id} link). Rural ZIPs often have one store, and
 * Google Maps then answers with a single place, or a listing without that link,
 * so we fall back to a Google search for walmart.com/store pages near the ZIP.
 */
export async function findStores(zipCode) {
  let stores = [];
  try {
    const maps = await serpLimit(() =>
      fetchJson(serpUrl({ engine: "google_maps", type: "search", q: `Walmart ${zipCode}` }))
    );
    stores = storesFromMaps(maps);
  } catch (err) {
    console.warn(`[walmart] maps store lookup for ${zipCode} failed: ${err.message}`);
  }
  if (stores.length < 2) {
    const web = await serpLimit(() =>
      fetchJson(serpUrl({ engine: "google", q: `Walmart Supercenter ${zipCode} site:walmart.com/store`, gl: "us", hl: "en", num: 10 }))
    );
    stores = [...stores, ...storesFromWeb(web)];
  }
  stores = dedupe(stores).slice(0, 5);
  if (!stores.length) console.warn(`[walmart] no stores found for ZIP ${zipCode}`);
  return stores;
}
