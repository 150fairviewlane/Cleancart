import { test } from "node:test";
import assert from "node:assert/strict";
import { cheaperSwap, saleSavings, cartSaleSavings, isStoreBrand, pantryKey, sharedIngredients } from "../shared/savings.js";
import { sizeToNeed } from "../services/pipeline.js";

test("sale savings only when the was price is higher", () => {
  assert.equal(saleSavings({ price: 3.98, was_price: 4.98 }), 1);
  assert.equal(saleSavings({ price: 3.98, was_price: 3.98 }), 0);
  assert.equal(saleSavings({ price: 3.98, was_price: null }), 0);
  assert.equal(cartSaleSavings([{ card: { price: 1.84, was_price: 2.28 }, qty: 2 }, { card: { price: 5 }, qty: 1 }]), 0.88);
});

test("store brands are recognized", () => {
  assert.ok(isStoreBrand({ title: "Great Value Organic Black Beans, 15 oz" }));
  assert.ok(isStoreBrand({ brand: "Marketside" }));
  assert.ok(!isStoreBrand({ title: "Bush's Black Beans, 15 oz" }));
});

test("cheaper swap by cost to cover the recipe", () => {
  const cur = { item_id: "a", price: 6, cost_for_need: 6, personal_score: 8 };
  const cheap = { item_id: "b", price: 2.5, cost_for_need: 2.5, personal_score: 8, title: "Great Value" };
  const lessHealthy = { item_id: "c", price: 1, cost_for_need: 1, personal_score: 5 };
  const s = cheaperSwap(cur, 1, [cur, cheap, lessHealthy]);
  assert.equal(s.card.item_id, "b");
  assert.equal(s.save, 3.5);
  assert.equal(s.basis, "need");
});

test("cheaper swap by price per amount, and no tiny savings", () => {
  const cur = { item_id: "a", price: 4, size_ml: 453.6 };       // 16 oz for $4
  const same = { item_id: "b", price: 3, size_ml: 425.2 };       // 15 oz for $3
  assert.deepEqual(cheaperSwap(cur, 1, [same]), { card: same, save: 0.8, basis: "amount" });
  const big = { item_id: "d", price: 6, size_ml: 907.2 };        // 32 oz: cheaper per oz, but twice as much
  assert.equal(cheaperSwap(cur, 1, [big]), null);
  const near = { item_id: "c", price: 3.8, size_ml: 453.6 };
  assert.equal(cheaperSwap(cur, 1, [near]), null);
  assert.equal(cheaperSwap(cur, 1, [{ ...same, compromise: "Contains Red 40" }]), null);
});

test("pantry keys match plurals", () => {
  assert.equal(pantryKey("Carrots"), pantryKey("carrot"));
  assert.equal(pantryKey("Tomatoes"), "tomato");
  assert.equal(pantryKey("Apples"), "apple");
  assert.equal(pantryKey("glass"), "glass");
});

test("shared ingredients between meals", () => {
  const picked = [{ ingredient_names: ["Chicken breast", "Onions", "Rice"] }];
  assert.equal(sharedIngredients({ ingredient_names: ["onion", "rice", "beef"] }, picked), 2);
});

test("cards get size in ml for per-amount comparisons", () => {
  const [c] = sizeToNeed([{ item_id: "1", title: "Rice, 32 oz", price: 3 }], { quantity_text: "" });
  assert.ok(Math.abs(c.size_ml - 907.2) < 0.1);
});
