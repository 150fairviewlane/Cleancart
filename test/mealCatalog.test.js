import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIngredient, packCount } from "../services/ingredientParser.js";
import { mealProfile, expandMeals, mergeItemLists, mealFit, inferCategory } from "../services/mealCatalog.js";
import { HOUSE_MEALS } from "../data/houseMeals.js";

const meal = (title, lines, extra = {}) => {
  const ingredients = lines.map(parseIngredient);
  return { slug: title.toLowerCase().replace(/\W+/g, "-"), title, servings: 4, ingredients, ...mealProfile(ingredients, extra.nutrition), ...extra };
};

test("parses quantities, units, package sizes and pantry staples", () => {
  const beans = parseIngredient("1 can (15 ounces) black beans, drained and rinsed");
  assert.equal(beans.quantity, 1);
  assert.equal(beans.unit, "can");
  assert.equal(beans.size_note, "15 ounces");
  assert.equal(beans.search_query, "canned black beans");
  assert.equal(beans.aisle, "Canned & Jarred");
  const beef = parseIngredient("1 ½ pounds lean ground beef");
  assert.equal(beef.quantity, 1.5);
  assert.equal(beef.kind, "whole_food");
  assert.equal(parseIngredient("1/4 teaspoon ground black pepper").pantry, true);
  assert.equal(parseIngredient("2 tablespoons olive oil").pantry, true);
  assert.equal(parseIngredient("4 medium potatoes, sliced").name, "potatoes");
});

test("pack counts scale cans and eggs, not spices", () => {
  assert.equal(packCount(parseIngredient("2 cans (15 ounces) kidney beans"), 1.5), 3);
  assert.equal(packCount(parseIngredient("8 eggs"), 2), 2);
  assert.equal(packCount(parseIngredient("1 teaspoon dried thyme"), 2), 2);
  assert.equal(packCount(parseIngredient("1 teaspoon dried thyme"), 1), 1);
});

test("expands picked meals and merges shared ingredients", () => {
  const a = meal("Chili", ["1 can (15 ounces) kidney beans", "1 medium onion", "1 teaspoon salt"]);
  const b = meal("Rice and Beans", ["2 cans (15 ounces) kidney beans", "1 large onion"]);
  const { items, pantry_staples_assumed } = expandMeals([{ meal: a, servings: 4 }, { meal: b, servings: 4 }]);
  const beans = items.find((i) => i.name === "kidney beans");
  assert.equal(beans.pack_count, 3);
  assert.deepEqual(beans.from_meals, ["Chili", "Rice and Beans"]);
  assert.equal(items.find((i) => i.name === "onion").pack_count, 1);
  assert.deepEqual(pantry_staples_assumed, ["salt"]);
  for (const i of items) for (const k of ["name", "search_query", "category", "kind", "quantity_text", "pack_count", "from_meals"]) assert.ok(k in i, k);

  const merged = mergeItemLists(items, [{ name: "onions", search_query: "onions", category: "Produce", kind: "whole_food", quantity_text: "1 bag", pack_count: 1, from_meals: [] }]);
  assert.equal(merged.length, items.length);
});

test("tags and allergens from recipe ingredients", () => {
  const parm = meal("Chicken Parmesan", HOUSE_MEALS.find((m) => m.slug === "house-chicken-parmesan").ingredients);
  assert.ok(parm.allergens.includes("gluten"));
  assert.ok(parm.allergens.includes("milk"));
  assert.ok(parm.allergens.includes("eggs"));
  assert.ok(!parm.diet_flags.includes("vegetarian"));
  const tacos = meal("Bean Tacos", ["12 corn tortillas", "1 can (15 ounces) black beans", "1 avocado"], { nutrition: { sodium_mg: 300, fiber_g: 9 } });
  assert.ok(tacos.diet_flags.includes("gluten_free"));
  assert.ok(tacos.diet_flags.includes("vegan"));
  assert.ok(tacos.tags.includes("lower_sodium"));
});

test("profile fit flags allergen conflicts and matching tags", () => {
  const soup = meal("Lentil Soup", ["1 cup dried lentils", "2 medium carrots", "1 can (15 ounces) diced tomatoes"], { nutrition: { sodium_mg: 200 }, serving_size_g: 300 });
  const f = mealFit(soup, { conditions: ["hypertension", "gerd"], diets: ["vegetarian"] });
  assert.ok(f.good.includes("Lower sodium"));
  assert.ok(f.good.includes("Vegetarian"));
  assert.ok(f.warn.includes("Acidic"));
  const parm = meal("Chicken Parmesan", ["1 cup shredded mozzarella cheese", "8 ounces spaghetti"]);
  assert.deepEqual(mealFit(parm, { allergens: ["milk"] }).conflicts, ["Contains milk"]);
  assert.ok(mealFit(parm, { conditions: ["celiac"] }).conflicts.length > 0);
});

test("category inference", () => {
  assert.equal(inferCategory("Chicken Pozole Soup"), "soups");
  assert.equal(inferCategory("Blueberry Baked Oats"), "breakfast");
  assert.equal(inferCategory("Tasty Tacos", ["ground turkey", "tortillas"]), "chicken");
  assert.equal(inferCategory("Brown Rice Pilaf with Sage"), "sides");
});

test("every house meal parses into a full record", () => {
  const slugs = new Set();
  for (const m of HOUSE_MEALS) {
    assert.ok(!slugs.has(m.slug), `duplicate ${m.slug}`);
    slugs.add(m.slug);
    assert.match(m.slug, /^house-[a-z0-9-]+$/);
    const parsed = m.ingredients.map(parseIngredient);
    for (const p of parsed) assert.ok(p.name && p.name.length > 1, `${m.title}: ${p.raw}`);
  }
  assert.ok(HOUSE_MEALS.length >= 70);
});
