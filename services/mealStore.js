// Database access for the meal catalog and its photos.
import { createHash } from "node:crypto";
import { query } from "../db/index.js";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildMealRecord, MYPLATE_CREDIT } from "./mealCatalog.js";
import { HOUSE_MEALS } from "../data/houseMeals.js";
import { photoCredits } from "./houseMealPhotos.js";

export { buildMealRecord, MYPLATE_CREDIT };
const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
export const PHOTO_DIR = path.join(DATA_DIR, "meal-photos");

export async function upsertMeal(r) {
  await query(
    `INSERT INTO meals (slug, origin, title, category, description, servings, serving_size_g, ingredients, directions,
                        nutrition, allergens, diet_flags, tags, source_name, source_url, credit, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
     ON CONFLICT (slug) DO UPDATE SET
       origin=EXCLUDED.origin, title=EXCLUDED.title, category=EXCLUDED.category, description=EXCLUDED.description,
       servings=EXCLUDED.servings, serving_size_g=EXCLUDED.serving_size_g, ingredients=EXCLUDED.ingredients,
       directions=EXCLUDED.directions, nutrition=EXCLUDED.nutrition, allergens=EXCLUDED.allergens,
       diet_flags=EXCLUDED.diet_flags, tags=EXCLUDED.tags, source_name=EXCLUDED.source_name,
       source_url=EXCLUDED.source_url, credit=EXCLUDED.credit, updated_at=NOW()`,
    [r.slug, r.origin, r.title, r.category, r.description, r.servings, r.serving_size_g, JSON.stringify(r.ingredients),
     JSON.stringify(r.directions), r.nutrition ? JSON.stringify(r.nutrition) : null, r.allergens, r.diet_flags, r.tags,
     r.source_name, r.source_url, r.credit]
  );
  listCache = null;
}

export async function saveMealImage(slug, bytes, contentType, { originalUrl = null, credit = null } = {}) {
  const sha = createHash("sha256").update(bytes).digest("hex");
  await query(
    `INSERT INTO meal_images (slug, content_type, bytes, sha256, original_url) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (slug) DO UPDATE SET content_type=EXCLUDED.content_type, bytes=EXCLUDED.bytes,
       sha256=EXCLUDED.sha256, original_url=EXCLUDED.original_url, fetched_at=NOW()`,
    [slug, contentType, bytes, sha, originalUrl]
  );
  await query(`UPDATE meals SET has_image = TRUE, image_credit = COALESCE($2, image_credit) WHERE slug = $1`, [slug, credit]);
  listCache = null;
}

export async function getMealImage(slug) {
  const { rows } = await query(`SELECT content_type, bytes, sha256 FROM meal_images WHERE slug = $1`, [slug]);
  return rows[0] || null;
}

/**
 * Loads the catalog from files on each start: house staples (data/houseMeals.js),
 * MyPlate recipes (data/myplate-meals.json, written by the import Action) and
 * photos (data/meal-photos/<slug>.webp|jpg|png). Re-running is safe.
 */
export async function seedMeals() {
  const records = HOUSE_MEALS.map((m) => buildMealRecord({ ...m, origin: "house" }));
  let myplate = [];
  try {
    myplate = JSON.parse(await readFile(path.join(DATA_DIR, "myplate-meals.json"), "utf8")).meals || [];
  } catch (e) {
    if (e.code !== "ENOENT") console.error("[meals] could not read myplate-meals.json:", e.message);
  }
  for (const m of myplate) records.push(buildMealRecord({ ...m, origin: "myplate", credit: MYPLATE_CREDIT }));

  const photos = new Map();
  try {
    for (const f of await readdir(PHOTO_DIR)) {
      const m = f.match(/^([a-z0-9-]+)\.(webp|jpe?g|png)$/);
      if (m) photos.set(m[1], f);
    }
  } catch { /* no photos yet */ }

  for (const r of records) {
    await upsertMeal(r);
    await query(`UPDATE meals SET image_path = $2, active = TRUE WHERE slug = $1`, [r.slug, photos.get(r.slug) || null]);
  }
  // MyPlate recipes removed from the file are hidden, not deleted.
  await query(`UPDATE meals SET active = FALSE WHERE origin = 'myplate' AND NOT (slug = ANY($1))`, [myplate.map((m) => m.slug)]);
  listCache = null;
  return { house: HOUSE_MEALS.length, myplate: myplate.length, photos: photos.size };
}

const LIST_COLUMNS = `slug, origin, title, category, description, servings, serving_size_g, ingredients, nutrition,
  allergens, diet_flags, tags, source_name, source_url, credit, has_image, image_credit, image_path,
  (SELECT sha256 FROM meal_images i WHERE i.slug = meals.slug) AS image_sha`;

const PHOTO_CREDITS = photoCredits(); // Pexels credits for the house meals' photo files

const toPublic = ({ image_sha, image_path, ...r }) => ({
  ...r,
  ...(image_path && PHOTO_CREDITS.has(r.slug)
    ? { image_credit: PHOTO_CREDITS.get(r.slug).credit, image_source_url: PHOTO_CREDITS.get(r.slug).url } : {}),
  // A photo file in data/meal-photos wins; otherwise one saved in the database.
  image_url: image_path ? `/meal-photos/${image_path}`
    : r.has_image ? `/api/meals/${r.slug}/image?v=${String(image_sha || "").slice(0, 10)}` : null,
});

let listCache = null; // { at, meals }
const LIST_TTL_MS = 5 * 60 * 1000;

/** All active meals, photos first, then by title. */
export async function listMeals() {
  if (listCache && Date.now() - listCache.at < LIST_TTL_MS) return listCache.meals;
  const { rows } = await query(`SELECT ${LIST_COLUMNS} FROM meals WHERE active ORDER BY (image_path IS NOT NULL OR has_image) DESC, title`);
  const meals = rows.map(toPublic);
  listCache = { at: Date.now(), meals };
  return meals;
}

export async function getMealsBySlugs(slugs) {
  if (!slugs.length) return new Map();
  const { rows } = await query(`SELECT ${LIST_COLUMNS} FROM meals WHERE active AND slug = ANY($1)`, [slugs]);
  return new Map(rows.map((r) => [r.slug, toPublic(r)]));
}
