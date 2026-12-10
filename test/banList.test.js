import { test } from "node:test";
import assert from "node:assert/strict";
import { detectAdditives, banReasons, DEFAULT_BANS } from "../services/banList.js";

const has = (text, needle) => detectAdditives(text).some((d) => d.includes(needle));

test("catches dye spelling variants", () => {
  for (const t of ["FD&C Red No. 40", "Red #40", "red 40 lake", "Allura Red AC", "E129", "Yellow 5 Lake", "Red 3", "erythrosine"]) {
    assert.ok(has(t, "Red") || has(t, "Yellow"), t);
  }
});

test("separates HFCS from plain corn syrup", () => {
  assert.deepEqual(detectAdditives("sugar, high fructose corn syrup, salt"), ["hfcs:high-fructose corn syrup"]);
  assert.deepEqual(detectAdditives("corn syrup solids, salt"), ["corn_syrup:corn syrup"]);
  assert.deepEqual(detectAdditives("Corn Syrup, High Fructose"), ["hfcs:high-fructose corn syrup"]);
});

test("catches every artificial sweetener", () => {
  for (const s of ["sucralose", "aspartame", "acesulfame potassium", "Ace-K", "saccharin", "neotame", "advantame"]) {
    assert.ok(has(s, "artificial_sweeteners"), s);
  }
});

test("does not flag clean labels", () => {
  assert.deepEqual(detectAdditives("Organic tomatoes, sea salt, basil, red bell peppers"), []);
  assert.deepEqual(detectAdditives("water, cane sugar, blueberries"), []);
});

test("ban list only rejects selected categories", () => {
  const found = detectAdditives("sugar, sodium benzoate, sucralose");
  assert.deepEqual(banReasons(found, DEFAULT_BANS), ["sucralose"]);
  assert.deepEqual(banReasons(found, ["synthetic_preservatives"]), ["sodium benzoate"]);
  assert.deepEqual(banReasons(found, []), []);
});
