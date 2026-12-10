import { demoMode } from "../../services/config.js";
import * as api from "./api.js";
import * as demo from "./demoCatalog.js";
import { buildCartLinks, productUrl, isValidItemId } from "./cartLink.js";

/** @type {import("../types.js").RetailerAdapter} */
export default {
  id: "walmart",
  name: "Walmart",
  storeLabel: "Walmart store",
  isValidItemId,
  productUrl,
  buildCartLinks,
  findStores: (zip) => (demoMode() ? demo.demoStores(zip) : api.findStores(zip)),
  search: (q, opts) => (demoMode() ? demo.demoSearch(q) : api.search(q, opts)),
  getProductDetails: (item, opts) => (demoMode() ? demo.demoProduct(item.item_id) : api.getProductDetails(item, opts)),
};
