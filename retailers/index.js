// Registry of grocery retailers. Add new adapters here.
import walmart from "./walmart/index.js";

const adapters = [walmart];
const byId = new Map(adapters.map((a) => [a.id, a]));

export const DEFAULT_RETAILER = "walmart";
export const listRetailers = () => adapters.map(({ id, name, storeLabel }) => ({ id, name, storeLabel }));
export function getRetailer(id = DEFAULT_RETAILER) {
  const r = byId.get(id);
  if (!r) throw new Error(`Unknown retailer: ${id}`);
  return r;
}
