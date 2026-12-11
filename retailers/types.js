/**
 * The contract every grocery retailer implements. To add a store (Kroger,
 * Target, ...), create retailers/<id>/index.js exporting one of these and
 * register it in retailers/index.js. Nothing else in the app changes.
 *
 * @typedef {Object} RetailerProduct  A search result, in the shape the core uses.
 * @property {string} item_id         Retailer's own item id (Walmart: us_item_id)
 * @property {string|null} product_ref Optional second id the retailer needs for lookups
 * @property {string} title
 * @property {number|null} price
 * @property {number|null} [was_price] Regular price when the item is on sale
 * @property {string|null} price_per_unit
 * @property {string|null} thumbnail
 * @property {string} url             Product page
 * @property {boolean} sponsored
 * @property {boolean} in_stock      False when the search page says out of stock
 *
 * @typedef {Object} ProductDetails
 * @property {boolean} [available]   False when not buyable at the chosen store
 * @property {string|null} upc        Shared identity across retailers
 * @property {string|null} brand
 * @property {string|null} ingredients_text
 *
 * @typedef {Object} RetailerAdapter
 * @property {string} id                          Short key, e.g. "walmart"
 * @property {string} name                        Display name
 * @property {string} storeLabel                  e.g. "Walmart store"
 * @property {(zip: string) => Promise<{store_id: string, name: string, address: string}[]>} findStores
 * @property {(query: string, opts: {storeId?: string, limit: number, page?: number}) => Promise<RetailerProduct[]>} search
 * @property {(item: RetailerProduct, opts: {storeId?: string}) => Promise<ProductDetails|null>} getProductDetails
 * @property {(items: {item_id: string, qty: number}[], opts: {storeId?: string}) => {mode: "live"|"mock", cartUrl: string|null, cartUrls: string[], productUrls: {item_id: string, url: string}[]}} buildCartLinks
 * @property {(itemId: string) => string} productUrl
 * @property {(itemId: string) => boolean} isValidItemId
 */
export {};
