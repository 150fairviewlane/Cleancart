import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCartLinks } from "../retailers/walmart/cartLink.js";

test("builds a mock Walmart cart link with quantities and store", () => {
  const out = buildCartLinks(
    [{ item_id: "123", qty: 2 }, { item_id: "456", qty: 1 }, { item_id: "bad-id", qty: 1 }],
    { storeId: "5260" }
  );
  assert.equal(out.mode, "mock");
  assert.equal(out.cartUrl, "https://affil.walmart.com/cart/addToCart?items=123|2,456|1&storeId=5260");
  assert.equal(out.productUrls.length, 2);
  assert.equal(out.productUrls[0].url, "https://www.walmart.com/ip/123");
});

test("splits very long lists into several links", () => {
  const items = Array.from({ length: 120 }, (_, i) => ({ item_id: String(1000 + i), qty: 1 }));
  assert.equal(buildCartLinks(items).cartUrls.length, 3);
});
