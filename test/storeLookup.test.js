import { test } from "node:test";
import assert from "node:assert/strict";
import { storesFromMaps, storesFromWeb } from "../retailers/walmart/api.js";

test("reads a single Google Maps place, not just a list", () => {
  const data = { place_results: { title: "Walmart Supercenter", address: "2 Bypass Rd, Cleveland, GA 30528", website: "https://www.walmart.com/store/1065-cleveland-ga?veh=seo_loc" } };
  assert.deepEqual(storesFromMaps(data), [{ store_id: "1065", name: "Walmart Supercenter", address: "2 Bypass Rd, Cleveland, GA 30528" }]);
});

test("skips map listings without a store link or that aren't Walmart", () => {
  const data = { local_results: [
    { title: "Walmart Supercenter", website: "https://www.walmart.com/" },
    { title: "Ingles Markets", website: "https://www.walmart.com/store/9-x-ga" },
    { title: "Walmart Neighborhood Market", website: "https://www.walmart.com/store/5843-gainesville-ga", address: "1 Main St" },
  ] };
  assert.deepEqual(storesFromMaps(data).map((s) => s.store_id), ["5843"]);
});

test("falls back to walmart.com/store pages from web search", () => {
  const data = { organic_results: [
    { title: "Cleveland Supercenter", link: "https://www.walmart.com/store/1065-cleveland-ga" },
    { title: "Walmart.com", link: "https://www.walmart.com/" },
  ] };
  assert.deepEqual(storesFromWeb(data), [{ store_id: "1065", name: "Walmart (Cleveland, GA)", address: "Cleveland, GA" }]);
});
