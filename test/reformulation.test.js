import { test } from "node:test";
import assert from "node:assert/strict";
import { describeReformulation, hashIngredients } from "../services/ingredientVetter.js";
import { heuristicScore } from "../services/scoring.js";

test("describes dropped additives", () => {
  assert.equal(describeReformulation(["hfcs:high-fructose corn syrup"], []), "Dropped high-fructose corn syrup");
  assert.equal(describeReformulation([], ["artificial_dyes:Red 40 (Allura Red)"]), "Now contains Red 40 (Allura Red)");
  assert.equal(describeReformulation([], []), "Recipe updated");
});

test("ingredient hash ignores case and punctuation but not content", () => {
  assert.equal(hashIngredients("Sugar, Salt."), hashIngredients("sugar,  salt"));
  assert.notEqual(hashIngredients("sugar, salt"), hashIngredients("cane sugar, salt"));
  assert.equal(hashIngredients(null), null);
});

test("rule-based score penalizes flagged additives and caps unknown labels", () => {
  assert.ok(heuristicScore({ ingredients_text: "potatoes, sugar, red 40" }).health_score < heuristicScore({ ingredients_text: "potatoes, sunflower oil, salt" }).health_score);
  assert.ok(heuristicScore({ ingredients_text: null, title: "Chips" }).health_score <= 6);
});
