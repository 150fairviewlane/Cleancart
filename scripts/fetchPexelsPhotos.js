#!/usr/bin/env node
// Downloads a Pexels photo for each house meal listed in data/houseMealPhotos.json
// into data/meal-photos/<slug>.jpg and records the photographer credit.
// Photos are committed to the repo (not hotlinked); the server loads them into the
// database on start (services/houseMealPhotos.js).
//
//   PEXELS_API_KEY=... node scripts/fetchPexelsPhotos.js            only meals without a photo, or whose photo_id changed
//   PEXELS_API_KEY=... node scripts/fetchPexelsPhotos.js --force    re-pick every photo
//
// To swap a photo: set "photo_id" to the number at the end of a pexels.com/photo/... URL, then re-run.
import { readFile, writeFile, access, rm, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "data", "houseMealPhotos.json");
const KEY = process.env.PEXELS_API_KEY;
const force = process.argv.includes("--force");
if (!KEY) { console.error("Set PEXELS_API_KEY (free at https://www.pexels.com/api/)."); process.exit(1); }

async function pexels(pathAndQuery) {
  const res = await fetch(`https://api.pexels.com/v1/${pathAndQuery}`, { headers: { Authorization: KEY } });
  if (!res.ok) throw new Error(`Pexels ${res.status} for ${pathAndQuery}`);
  return res.json();
}
const exists = (f) => access(f).then(() => true, () => false);

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

// Meals marked "review": true get small previews of the top search results in
// data/pexels-candidates/ (named <slug>__<photo id>.jpg), so a person can pick a photo_id.
// The folder is cleared on every run and removed once nothing is marked for review.
const candDir = path.join(root, "data", "pexels-candidates");
await rm(candDir, { recursive: true, force: true });
for (const [slug, m] of Object.entries(manifest)) {
  if (!m.review) continue;
  await mkdir(candDir, { recursive: true });
  const { photos } = await pexels(`search?query=${encodeURIComponent(m.query)}&orientation=landscape&per_page=12`);
  for (const p of photos) {
    const img = await fetch(`${p.src.original}?auto=compress&cs=tinysrgb&fit=crop&w=320&h=240`);
    if (img.ok) await writeFile(path.join(candDir, `${slug}__${p.id}.jpg`), Buffer.from(await img.arrayBuffer()));
  }
  console.log(`? ${slug}: ${photos.length} candidates for "${m.query}"`);
}
const used = new Set(Object.values(manifest).map((m) => m.downloaded_id).filter(Boolean));
let changed = 0;

for (const [slug, m] of Object.entries(manifest)) {
  const file = `data/meal-photos/${slug}.jpg`;
  const upToDate = m.file && m.downloaded_id && (!m.photo_id || m.photo_id === m.downloaded_id) && (await exists(path.join(root, m.file)));
  if (upToDate && !force) continue;

  let photo;
  if (m.photo_id) {
    photo = await pexels(`photos/${m.photo_id}`);
  } else {
    const { photos } = await pexels(`search?query=${encodeURIComponent(m.query)}&orientation=landscape&per_page=15`);
    photo = photos.find((p) => !used.has(p.id) || p.id === m.downloaded_id) || photos[0];
  }
  if (!photo) { console.warn(`! ${slug}: no results for "${m.query}"`); continue; }

  // 800x600 (the card's 4:3 shape), compressed by Pexels' image CDN.
  const img = await fetch(`${photo.src.original}?auto=compress&cs=tinysrgb&fit=crop&w=800&h=600`);
  if (!img.ok) throw new Error(`Download ${img.status} for photo ${photo.id}`);
  await writeFile(path.join(root, file), Buffer.from(await img.arrayBuffer()));

  used.delete(m.downloaded_id);
  used.add(photo.id);
  Object.assign(m, {
    file,
    downloaded_id: photo.id,
    photographer: photo.photographer,
    photographer_url: photo.photographer_url,
    pexels_url: photo.url,
    alt: photo.alt || null,
  });
  changed++;
  console.log(`✓ ${slug}: ${photo.url} by ${photo.photographer}`);
}

await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`${changed} photo(s) downloaded.`);
