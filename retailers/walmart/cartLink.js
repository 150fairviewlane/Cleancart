// Walmart cart handoff. Walmart has no public, documented multi-item cart API.
// This add-to-cart link is the format Walmart affiliate tools use
// (items=ID|QTY,ID|QTY). If Walmart changes it, only this file changes.
import { config } from "../../services/config.js";

const CART_BASE = "https://affil.walmart.com/cart/addToCart";
const MAX_ITEMS_PER_LINK = 50;

export const productUrl = (itemId) => `https://www.walmart.com/ip/${encodeURIComponent(itemId)}`;
export const isValidItemId = (id) => /^\d{1,20}$/.test(String(id));

function wrapAffiliate(url) {
  if (!config.affiliateId) return url;
  // Impact tracking link for the Walmart affiliate program.
  const base = `https://goto.walmart.com/c/${encodeURIComponent(config.affiliateId)}/${config.affiliateAdId}/${config.affiliateCampaignId}`;
  return `${base}?veh=aff&u=${encodeURIComponent(url)}`;
}

/** @param {{item_id: string, qty: number}[]} items */
export function buildCartLinks(items, { storeId } = {}) {
  const valid = items.filter((i) => isValidItemId(i.item_id));
  const cartUrls = [];
  for (let i = 0; i < valid.length; i += MAX_ITEMS_PER_LINK) {
    const chunk = valid.slice(i, i + MAX_ITEMS_PER_LINK);
    let url = `${CART_BASE}?items=${chunk.map((x) => `${x.item_id}|${Math.max(1, Math.round(x.qty || 1))}`).join(",")}`;
    if (storeId && /^\d{1,6}$/.test(storeId)) url += `&storeId=${storeId}`;
    cartUrls.push(wrapAffiliate(url));
  }
  return {
    mode: config.affiliateId ? "live" : "mock",
    cartUrl: cartUrls[0] || null,
    cartUrls,
    productUrls: valid.map((i) => ({ item_id: i.item_id, url: productUrl(i.item_id) })),
  };
}
