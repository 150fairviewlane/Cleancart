import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseRecipePage, classifySource, extractRecipeLinks, parseRobots } from "../scripts/myplate/parse.js";

const html = await readFile(new URL("./fixtures/myplate-recipe.html", import.meta.url), "utf8");
const URL_ = "https://www.myplate.gov/recipes/baked-chicken-vegetables";

test("parses title, photo, ingredients, servings, source and nutrition", () => {
  const r = parseRecipePage(html, URL_);
  assert.equal(r.title, "Baked Chicken with Vegetables");
  assert.equal(r.image_url, "https://www.myplate.gov/sites/default/files/styles/recipe/public/2020-12/BakedChickenVeg.jpg");
  assert.equal(r.ingredients.length, 7);
  assert.equal(r.ingredients[0], "4 medium potatoes, sliced");
  assert.equal(r.directions.length, 2);
  assert.equal(r.servings, 6);
  assert.equal(r.serving_size_g, 314);
  assert.equal(r.source_name, "What's Cooking? USDA Mixing Bowl");
  assert.equal(r.nutrition.sodium_mg, 132);
  assert.equal(r.nutrition.protein_g, 29);
  assert.equal(r.nutrition.added_sugars_g, undefined);
});

test("imports federal sources only", () => {
  assert.equal(classifySource("What's Cooking? USDA Mixing Bowl").federal, true);
  assert.equal(classifySource("USDA Food and Nutrition Service, Team Nutrition").federal, true);
  assert.equal(classifySource("National Heart, Lung, and Blood Institute").federal, true);
  assert.equal(classifySource("Go With Chicken, University of Wisconsin Cooperative Extension Service, Eau Claire County").federal, false);
  assert.equal(classifySource("USDA SNAP-Ed, Iowa State University Extension").federal, false);
  assert.equal(classifySource("Michigan Department of Health and Human Services").federal, false);
  assert.equal(classifySource("").federal, false);
});

test("finds same-site recipe links only", () => {
  const links = extractRecipeLinks(html + '<a href="https://example.com/recipes/x">x</a>', "https://www.myplate.gov");
  assert.deepEqual(links.sort(), ["https://www.myplate.gov/recipes/beef-stew", "https://www.myplate.gov/recipes/chicken-stew"]);
});

test("robots.txt rules and crawl delay", () => {
  const r = parseRobots("User-agent: *\nCrawl-delay: 10\nDisallow: /search\nDisallow: /*?f%5B\nAllow: /search/help\n");
  assert.equal(r.crawlDelaySec, 10);
  assert.equal(r.isAllowed("/recipes/beef-stew"), true);
  assert.equal(r.isAllowed("/search?q=x"), false);
  assert.equal(r.isAllowed("/search/help"), true);
  assert.equal(r.isAllowed("/myplate-kitchen/recipes?f%5B0%5D=x"), false);
});
