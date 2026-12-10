// Database access for the meal catalog and its photos.
import { createHash } from "node:crypto";
import { query } from "../db/index.js";
import { parseIngredient } from "./ingredientParser.js";
import { mealProfile, isMealCategory, inferCategory } from "./mealCatalog.js";
import { HOUSE_MEALS } from "../data/houseMeals.js";

export const MYPLATE_CREDIT = "Recipe: USDA MyPlate Kitchen";

/** Builds a full meal record from ingredient text lines. */
export function buildMealRecord(m) {
  const ingredients = (m.ingredients || []).map((x) => (typeof x === "string" ? parseIngredient(x) : x)).filter((i) => i.name);
  const profile = mealProfile(ingredients, m.nutrition);
  return {
    slug: m.slug,
    origin: m.origin,
    title: m.title,
    category: isMealCategory(m.category) ? m.category : inferCategory(m.title, ingredients.map((i) => i.name)),
    description: m.description || null,
    servings: Math.max(1, Math.round(m.servings || 4)),
    serving_size_g: m.serving_size_g || null,
    ingredients,
    directions: m.directions || [],
    nutrition: m.nutrition || null,
    ...profile,
    source_name: m.source_name || null,
    source_url: m.source_url || null,
    credit: m.credit || null,
  };
}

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

/** House meals come from code, so re-seed them on each start. Photos are kept. */
export async function seedHouseMeals() {
  for (const m of HOUSE_MEALS) await upsertMeal(buildMealRecord({ ...m, origin: "house" }));
  return HOUSE_MEALS.length;
}

const LIST_COLUMNS = `slug, origin, title, category, description, servings, serving_size_g, ingredients, nutrition,
  allergens, diet_flags, tags, source_name, source_url, credit, has_image, image_credit,
  (SELECT sha256 FROM meal_images i WHERE i.slug = meals.slug) AS image_sha,
  (SELECT original_url FROM meal_images i WHERE i.slug = meals.slug) AS image_source_url`;

const toPublic = (r) => ({
  ...r,
  image_url: r.has_image ? `/api/meals/${r.slug}/image?v=${String(r.image_sha || "").slice(0, 10)}` : null,
  image_sha: undefined,
});

let listCache = null; // { at, meals }
const LIST_TTL_MS = 5 * 60 * 1000;

/** All active meals, photos first, then by title. */
export async function listMeals() {
  if (listCache && Date.now() - listCache.at < LIST_TTL_MS) return listCache.meals;
  const { rows } = await query(`SELECT ${LIST_COLUMNS} FROM meals WHERE active ORDER BY has_image DESC, title`);
  const meals = rows.map(toPublic);
  listCache = { at: Date.now(), meals };
  return meals;
}

export async function getMealsBySlugs(slugs) {
  if (!slugs.length) return new Map();
  const { rows } = await query(`SELECT ${LIST_COLUMNS} FROM meals WHERE active AND slug = ANY($1)`, [slugs]);
  return new Map(rows.map((r) => [r.slug, toPublic(r)]));
}
