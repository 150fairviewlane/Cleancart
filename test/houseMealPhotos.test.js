import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { HOUSE_MEALS } from "../data/houseMeals.js";
import { loadPhotoManifest, photoCredits, pexelsCredit } from "../services/houseMealPhotos.js";

test("every house meal has a Pexels photo with a credit", () => {
  const manifest = loadPhotoManifest();
  for (const { slug } of HOUSE_MEALS) {
    const m = manifest[slug];
    assert.ok(m?.query, `${slug} needs a search query`);
    assert.equal(m.file, `data/meal-photos/${slug}.jpg`, `${slug} needs a photo`);
    assert.ok(existsSync(new URL(`../${m.file}`, import.meta.url)), `${m.file} is missing`);
    assert.ok(m.photographer && /^https:\/\/www\.pexels\.com\/photo\//.test(m.pexels_url), `${slug} needs a credit`);
  }
  assert.equal(pexelsCredit({ photographer: "Ana Ruiz" }), "Photo: Ana Ruiz / Pexels");
  assert.equal(photoCredits().get("house-meatloaf").credit, pexelsCredit(manifest["house-meatloaf"]));
});
