import { test } from "node:test";
import assert from "node:assert/strict";
import { formMismatches, sortCandidates } from "../services/productMatch.js";

const chicken = { name: "boneless skinless chicken breasts", category: "Meat & Seafood", kind: "whole_food" };
const broccoli = { name: "broccoli", category: "Produce", kind: "whole_food" };
const rice = { name: "jasmine rice", category: "Pantry", kind: "packaged", quantity_text: "1 1/2 cups" };
const ids = (xs) => xs.map((x) => x.item_id);

test("deli and cooked chicken are never picked for raw chicken breasts", () => {
  const { match, mismatch, excluded } = sortCandidates([
    { item_id: "1", title: "Hillshire Farm Ultra Thin Sliced Oven Roasted Deli Chicken Breast Lunch Meat, 9 oz", price: 3.5 },
    { item_id: "2", title: "Freshness Guaranteed Boneless Skinless Chicken Breasts, 2.5 lb", price: 8.9 },
    { item_id: "3", title: "Tyson Fully Cooked Grilled Chicken Breast Strips, 22 oz", price: 9.5 },
    { item_id: "4", title: "Great Value Frozen Boneless Skinless Chicken Breasts, 3 lb", price: 9.2 },
  ], chicken);
  assert.deepEqual(ids(match), ["2"]);
  assert.deepEqual(ids(mismatch), ["4"]);
  assert.deepEqual(ids(excluded).sort(), ["1", "3"]);
});

test("fresh broccoli comes before frozen", () => {
  const { match, mismatch } = sortCandidates([
    { item_id: "f", title: "Great Value Frozen Broccoli Florets, 12 oz", price: 1.2 },
    { item_id: "s", title: "Birds Eye Steamfresh Broccoli Cuts, 10.8 oz", price: 2.0 },
    { item_id: "h", title: "Fresh Broccoli Crowns, Each", price: 1.9 },
  ], broccoli);
  assert.deepEqual(ids(match), ["h"]);
  assert.deepEqual(ids(mismatch), ["f", "s"]);
});

test("microwave rice is not a match for dry jasmine rice", () => {
  const { match, mismatch } = sortCandidates([
    { item_id: "m", title: "Great Value Jasmine Rice Microwavable Pouch, 8.5 oz", price: 1.0 },
    { item_id: "r", title: "Ben's Original Ready Rice Jasmine Rice, 8.5 oz", price: 2.4 },
    { item_id: "d", title: "Great Value Jasmine Rice, 2 lb", price: 2.9 },
  ], rice);
  assert.deepEqual(ids(match), ["d"]);
  assert.deepEqual(ids(mismatch), ["m", "r"]);
});

test("recipes that ask for a form still get it", () => {
  assert.deepEqual(formMismatches("Great Value Frozen Sweet Corn, 12 oz", { name: "frozen corn", category: "Produce" }), []);
  assert.deepEqual(formMismatches("Hillshire Farm Smoked Sausage, 14 oz", { name: "smoked sausage", category: "Meat & Seafood" }), []);
  assert.deepEqual(formMismatches("Johnsonville Fully Cooked Andouille Sausage, 12 oz", { name: "andouille sausage", category: "Meat & Seafood" }), []);
  assert.deepEqual(formMismatches("Great Value Thick Sliced Bacon, 16 oz", { name: "bacon", category: "Meat & Seafood" }), []);
  assert.deepEqual(formMismatches("Swanson Roasted Chicken Broth, 32 oz", { name: "low-sodium chicken broth", category: "Pantry" }), []);
  assert.deepEqual(formMismatches("Great Value Ground Cumin, 2.5 oz", { name: "ground cumin", category: "Spices" }), []);
});

test("the cheapest bottle that covers the recipe gets checked first", () => {
  const soy = { name: "low-sodium soy sauce", category: "Pantry", kind: "packaged", quantity_text: "1/4 cup" };
  const { match } = sortCandidates([
    { item_id: "big", title: "Kikkoman Less Sodium Soy Sauce, 64 fl oz", price: 7.98 },
    { item_id: "mid", title: "La Choy Lite Soy Sauce, 15 fl oz", price: 2.5 },
    { item_id: "sm", title: "Great Value Reduced Sodium Soy Sauce, 10 fl oz", price: 1.48 },
    { item_id: "x", title: "Kikkoman Less Sodium Soy Sauce, 20 fl oz", price: 3.98 },
  ], soy);
  assert.deepEqual(ids(match).slice(0, 2), ["sm", "mid"]);
});
