#!/usr/bin/env node
// Adds or replaces a meal's photo, e.g. for the house staples once their photos exist.
//   npm run meal:image -- house-chicken-parmesan ./photos/chicken-parm.jpg --credit "CleanCart (AI-generated)"
import { readFile } from "node:fs/promises";
import path from "node:path";
import { initDb, pool, query } from "../db/index.js";
import { saveMealImage } from "../services/mealStore.js";

const [slug, file] = process.argv.slice(2);
const ci = process.argv.indexOf("--credit");
const credit = ci > 0 ? process.argv[ci + 1] : null;
const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

if (!slug || !file) {
  console.error("Usage: npm run meal:image -- <meal-slug> <image file> [--credit \"text\"]");
  process.exit(1);
}
const type = TYPES[path.extname(file).toLowerCase()];
if (!type) { console.error("Use a .jpg, .png or .webp file."); process.exit(1); }

await initDb();
const { rows } = await query("SELECT title FROM meals WHERE slug = $1", [slug]);
if (!rows.length) { console.error(`No meal with slug ${slug}.`); process.exit(1); }
const bytes = await readFile(file);
if (bytes.length > 3 * 1024 * 1024) { console.error("Keep photos under 3 MB."); process.exit(1); }
await saveMealImage(slug, bytes, type, { credit });
console.log(`Saved photo for ${rows[0].title} (${Math.round(bytes.length / 1024)} KB).`);
await pool.end();
