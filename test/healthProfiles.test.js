import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateHealth } from "../services/healthProfiles.js";

test("blood pressure profile penalizes high sodium", () => {
  const r = evaluateHealth({ title: "Soup", ingredients_text: "water, chicken, salt", nutrition: { sodium_mg: 750 } }, ["hypertension"]);
  assert.equal(r.penalty, 2);
  assert.match(r.reasons[0].reason, /sodium/i);
});

test("kidney profile flags phosphate and potassium additives", () => {
  const r = evaluateHealth({ title: "Ham", ingredients_text: "pork, water, sodium phosphate, potassium chloride" }, ["kidney_disease"]);
  assert.equal(r.penalty, 4);
});

test("celiac excludes gluten and lactose intolerance excludes dairy unless lactose-free", () => {
  assert.equal(evaluateHealth({ title: "Bread", allergens: ["gluten"] }, ["celiac"]).excluded.length, 1);
  assert.equal(evaluateHealth({ title: "Lactose Free Milk", allergens: ["milk"] }, ["lactose_intolerance"]).excluded.length, 0);
  assert.equal(evaluateHealth({ title: "Whole Milk", allergens: ["milk"] }, ["lactose_intolerance"]).excluded.length, 1);
});

test("warfarin only warns", () => {
  const r = evaluateHealth({ title: "Organic Baby Spinach" }, ["warfarin"]);
  assert.equal(r.penalty, 0);
  assert.equal(r.excluded.length, 0);
  assert.equal(r.reasons[0].effect, "warn");
});

test("no conditions means no changes", () => {
  assert.deepEqual(evaluateHealth({ title: "Chips", ingredients_text: "potatoes, salt" }, []), { excluded: [], penalty: 0, reasons: [] });
});
