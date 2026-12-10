// Photographer credits for the house meals' Pexels photos (data/houseMealPhotos.json).
// The photo files themselves are in data/meal-photos/ and are loaded like any other photo file.
// Fetch new ones with scripts/fetchPexelsPhotos.js (or the "Fetch Pexels meal photos" Action).
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export const pexelsCredit = (m) => `Photo: ${m.photographer} / Pexels`;

export function loadPhotoManifest() {
  try {
    return JSON.parse(readFileSync(path.join(root, "data", "houseMealPhotos.json"), "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") console.error("[meals] could not read houseMealPhotos.json:", e.message);
    return {};
  }
}

/** slug -> { credit, url } for every photo that has been downloaded. */
export function photoCredits(manifest = loadPhotoManifest()) {
  const out = new Map();
  for (const [slug, m] of Object.entries(manifest)) {
    if (m.file && m.photographer) out.set(slug, { credit: pexelsCredit(m), url: m.pexels_url });
  }
  return out;
}
