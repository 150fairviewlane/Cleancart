import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePackageSize, needFromText, needFromAmounts, packsToCover } from "../services/quantities.js";

test("reads package sizes from product titles", () => {
  assert.equal(parsePackageSize("Kikkoman Less Sodium Soy Sauce, 10 fl oz").text, "10 fl oz");
  assert.equal(Math.round(parsePackageSize("Kikkoman Soy Sauce 64 oz Jug").ml), 1814);
  assert.equal(parsePackageSize("Great Value Chicken Broth, 32 oz, 2 Pack").text, "2 x 32 oz");
  assert.equal(parsePackageSize("Great Value Large White Eggs, 12 Count").count, 12);
  assert.equal(parsePackageSize("Great Value 2% Milk, 1 Gallon").text, "1 gal");
  assert.equal(parsePackageSize("Fresh Broccoli Crowns"), null);
});

test("turns recipe amounts into a need", () => {
  assert.equal(Math.round(needFromText("1/4 cup").ml), 59);
  assert.equal(Math.round(needFromText("1/4 cup + 3 tablespoons").ml), 104);
  assert.equal(needFromText("2 cans"), null);
  assert.equal(needFromText("3"), null);
  assert.equal(Math.round(needFromAmounts([{ amount: 1.5, unit: "pound" }]).ml), 680);
});

test("1/4 cup of soy sauce fits in one small bottle", () => {
  const need = needFromText("1/4 cup");
  assert.equal(packsToCover(need, parsePackageSize("Soy Sauce, 10 fl oz")), 1);
  assert.equal(packsToCover(needFromText("5 cups"), parsePackageSize("Chicken Broth, 32 oz"), { liquid: true }), 2);
  assert.equal(packsToCover(need, null), 1);
  assert.equal(packsToCover(needFromText("8 cups"), parsePackageSize("Chicken Broth, 64 oz"), { liquid: true }), 1);
});

test("dry goods measured in cups need less weight", () => {
  // 1 1/2 cups of rice is about 10 oz, so one 10 oz bag covers it
  assert.equal(packsToCover(needFromText("1 1/2 cups"), parsePackageSize("Jasmine Rice, 10 oz")), 1);
  // but a liquid sold by volume is compared directly
  assert.equal(packsToCover(needFromText("1 1/2 cups"), parsePackageSize("Chicken Broth, 10 fl oz")), 2);
});
