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
    price_per_unit: r.price_per_unit ? `${r.price_per_unit.amount} / ${r.price_per_unit.unit}` : null,
    thumbnail: r.thumbnail ?? null,
    url: r.product_page_url || `https://www.walmart.com/ip/${r.us_item_id}`,
    sponsored: Boolean(r.sponsored),
    rating: r.rating ?? null,
    _out_of_stock: Boolean(r.out_of_stock),
    _seller: r.seller_name ?? null,
  };
}

export async function search(searchQuery, { storeId, limit }) {
  const data = await serpLimit(() => fetchJson(serpUrl({ engine: "walmart", query: searchQuery, store_id: storeId })));
  return (data.organic_results || [])
    .map(mapSearchResult)
    // Out-of-stock items and third-party marketplace sellers aren't on the local shelf.
    .filter((r) => r.item_id && !r._out_of_stock && (!r._seller || /walmart/i.test(r._seller)))
    .slice(0, limit)
    .map(({ _out_of_stock, _seller, ...r }) => r);
}

export async function getProductDetails({ item_id, product_ref }, { storeId }) {
  const data = await serpLimit(() =>
    fetchJson(serpUrl({ engine: "walmart_product", product_id: product_ref || item_id, store_id: storeId }))
  );
  const p = data.product_result || {};
  const spec = Object.fromEntries((p.specification_highlights || []).map((s) => [String(s.key || "").toLowerCase(), s.value]));
  return {
    upc: p.upc ? String(p.upc) : null,
    brand: p.brand || spec.brand || p.manufacturer || null,
    ingredients_text: typeof p.ingredients === "string" && p.ingredients.trim() ? p.ingredients.trim() : null,
  };
}

/**
 * SerpApi's Walmart engine filters by store_id, not ZIP. We find nearby stores
 * through Google Maps results and read the store number from each listing's
 * walmart.com/store/{id} link.
 */
export async function findStores(zipCode) {
  const data = await serpLimit(() =>
    fetchJson(serpUrl({ engine: "google_maps", type: "search", q: `Walmart Supercenter near ${zipCode}` }))
  );
  const seen = new Set();
  return (data.local_results || [])
    .map((r) => {
      const m = /walmart\.com\/store\/(\d+)/i.exec(r.website || "");
      return m && { store_id: m[1], name: r.title, address: r.address || "" };
    })
    .filter((s) => s && !seen.has(s.store_id) && seen.add(s.store_id))
    .slice(0, 5);
}
