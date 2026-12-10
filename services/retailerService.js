// Core wrapper around retailer adapters: adds caching and error handling so
// adapters stay simple network clients.
import { query } from "../db/index.js";
import { config, demoMode } from "./config.js";
import { getRetailer } from "../retailers/index.js";

const normalize = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

export async function searchProducts(retailerId, searchQuery, storeId, page = 1) {
  const retailer = getRetailer(retailerId);
  const key = `${retailer.id}|${storeId || "any"}|${normalize(searchQuery)}${page > 1 ? `|p${page}` : ""}`;
  const useCache = !demoMode();
  if (useCache) {
    const hit = await query(
      `SELECT results FROM search_cache WHERE cache_key = $1 AND fetched_at > NOW() - make_interval(hours => $2)`,
      [key, config.searchCacheHours]
    );
    if (hit.rows[0]) return hit.rows[0].results;
  }
  const results = (await retailer.search(searchQuery, { storeId, limit: config.searchResultsPerItem, page }))
    .map((r) => ({ ...r, in_stock: r.in_stock !== false, retailer: retailer.id }));
  if (useCache) {
    await query(
      `INSERT INTO search_cache (cache_key, results, fetched_at) VALUES ($1, $2, NOW())
       ON CONFLICT (cache_key) DO UPDATE SET results = EXCLUDED.results, fetched_at = NOW()`,
      [key, JSON.stringify(results)]
    );
  }
  return results;
}

export async function getProductDetails(retailerId, item, storeId) {
  try {
    return await getRetailer(retailerId).getProductDetails(item, { storeId });
  } catch (err) {
    console.warn(`[${retailerId}] details for ${item.item_id} failed: ${err.message}`);
    return null;
  }
}

export async function findStores(retailerId, zipCode) {
  if (!/^\d{5}$/.test(zipCode || "")) throw new Error("ZIP code must be 5 digits");
  const retailer = getRetailer(retailerId);
  const hit = await query(
    `SELECT stores FROM store_lookup_cache WHERE retailer = $1 AND zip_code = $2 AND fetched_at > NOW() - make_interval(days => $3)`,
    [retailer.id, zipCode, config.storeCacheDays]
  );
  if (hit.rows[0]) return hit.rows[0].stores;
  const stores = await retailer.findStores(zipCode);
  if (!demoMode() && stores.length) { // never cache "no stores", so a retry can find them
    await query(
      `INSERT INTO store_lookup_cache (retailer, zip_code, stores, fetched_at) VALUES ($1, $2, $3, NOW())
       ON CONFLICT (retailer, zip_code) DO UPDATE SET stores = EXCLUDED.stores, fetched_at = NOW()`,
      [retailer.id, zipCode, JSON.stringify(stores)]
    );
  }
  return stores;
}
