// Loads the committed Pexels photos for house meals (data/meal-photos/) into the
// database on server start, so they're served like any other meal photo.
// Only photos whose bytes changed are written. Fetch new ones with scripts/fetchPexelsPhotos.js.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { query } from "../db/index.js";
import { saveMealImage } from "./mealStore.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export const pexelsCredit = (m) => `Photo: ${m.photographer} / Pexels`;

export async function loadPhotoManifest() {
  return JSON.parse(await readFile(path.join(root, "data", "houseMealPhotos.json"), "utf8"));
}

export async function syncHouseMealPhotos() {
  const manifest = await loadPhotoManifest();
  const ready = Object.entries(manifest).filter(([, m]) => m.file && m.photographer);
  if (!ready.length) return 0;
  // Only meals that exist (the photo list can run ahead of data/houseMeals.js).
  const known = await query(`SELECT slug FROM meals WHERE slug = ANY($1)`, [ready.map(([s]) => s)]);
  const have = new Set(known.rows.map((r) => r.slug));
  const entries = ready.filter(([s]) => have.has(s));
  const { rows } = await query(`SELECT slug, sha256 FROM meal_images WHERE slug = ANY($1)`, [entries.map(([s]) => s)]);
  const current = new Map(rows.map((r) => [r.slug, r.sha256]));
  let saved = 0;
  for (const [slug, m] of entries) {
    const bytes = await readFile(path.join(root, m.file));
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (current.get(slug) === sha) continue;
    await saveMealImage(slug, bytes, "image/jpeg", { originalUrl: m.pexels_url, credit: pexelsCredit(m) });
    saved++;
  }
  return saved;
}
