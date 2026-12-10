#!/usr/bin/env node
// One-time import of USDA MyPlate Kitchen recipes into data/myplate-meals.json and data/meal-photos/.
// The app loads that file into the meals table on startup. Normally run by the
// "Import MyPlate recipes" GitHub Action (.github/workflows/import-myplate.yml).
//
//   npm run import:myplate -- --dry-run --limit 20     # parse and report, write nothing
//   npm run import:myplate                              # full import (slow on purpose)
//   npm run import:myplate -- --urls my-list.txt        # only these recipe URLs
//
// Rules it follows:
// - Reads robots.txt first and never requests a disallowed path. Stops if robots.txt can't be read.
// - One request at a time, at least DELAY seconds apart (default 6s, or the site's Crawl-delay if longer).
// - Imports only recipes whose "Source:" is a federal agency (see classifySource). Everything else
//   is skipped and listed in the report, so a person can review it.
// - Photos are downloaded once, shrunk to small WebP files and committed with the app. Nothing is hotlinked.
// - Recipes already in the data file are skipped unless --refresh, so the run can be stopped and resumed.
//
// MyPlate.gov was retired on 2026-01-07, so when no live address answers it reads the
// Internet Archive's saved copies (web.archive.org) instead, with the same rules.
//
// Options: --archive  --dry-run  --limit N  --refresh  --urls FILE  --delay SECONDS  --base URL  --no-images
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseRecipePage, extractRecipeLinks, classifySource, parseRobots } from "./myplate/parse.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };

// MyPlate is served from several addresses. Some hosts (e.g. Replit) can't resolve www.myplate.gov,
// so try each in order and use the first whose robots.txt can be read. --base pins one address.
const CANONICAL = "https://www.myplate.gov";
const MIRRORS = ["https://www.myplate.gov", "https://myplate.gov", "https://myplate-prod.azureedge.us", "https://myplate-prd.kwaps.platform.usda.gov"];
const PINNED = opt("base", process.env.MYPLATE_BASE || "");
const CANDIDATES = PINNED ? [PINNED.replace(/\/$/, "")] : MIRRORS;
const MYPLATE_HOSTS = new Set(MIRRORS.map((u) => new URL(u).host));
let BASE = CANDIDATES[0];
// MyPlate.gov was retired on 2026-01-07. When no live address answers, read the
// Internet Archive's copies of the federal recipe pages instead (public domain).
const WAYBACK = "https://web.archive.org";
let ARCHIVE = flag("archive");
const DRY = flag("dry-run");
const REFRESH = flag("refresh");
const IMAGES = !flag("no-images");
const LIMIT = Number(opt("limit", "0")) || Infinity;
const MIN_DELAY_SEC = Math.max(3, Number(opt("delay", "6")) || 6);
const MAX_LISTING_PAGES = 200;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const USER_AGENT = "CleanCartRecipeImporter/1.0 (one-time import of public-domain USDA recipes; polite crawl)";

/** "fetch failed" hides the real reason; dig out the network error code and message. */
function describeError(e) {
  const parts = [e.message];
  for (let c = e.cause, depth = 0; c && depth < 4; c = c.cause, depth++) {
    const bits = [c.code, c.errno && c.errno !== c.code ? c.errno : null, c.syscall, c.hostname || c.host, c.message].filter(Boolean);
    if (bits.length) parts.push(bits.join(" "));
    if (Array.isArray(c.errors)) for (const sub of c.errors) parts.push([sub.code, sub.address, sub.message].filter(Boolean).join(" "));
  }
  return [...new Set(parts)].join(" | ");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let robots;
let delayMs;
let lastRequest = 0;

// The Internet Archive throttles hard: after a 429 it may refuse connections for a while.
// So go slower there, back off for minutes, and stop cleanly (saving progress) if it keeps refusing.
const ARCHIVE_MIN_DELAY_SEC = 15;
const BACKOFF_SEC = [120, 300, 600];
let consecutiveFailures = 0;
const MAX_CONSECUTIVE_FAILURES = 4;
const START = Date.now();
const TIME_BUDGET_MS = Number(opt("minutes", "300")) * 60 * 1000; // stop before the 6-hour Actions limit
class StopRun extends Error {}

async function politeFetch(url, { binary = false } = {}) {
  const u = new URL(url);
  if ((u.host === new URL(BASE).host || MYPLATE_HOSTS.has(u.host)) && !robots.isAllowed(u.pathname + u.search)) {
    throw Object.assign(new Error(`robots.txt disallows ${u.pathname}`), { robots: true });
  }
  if (Date.now() - START > TIME_BUDGET_MS) throw new StopRun("time budget used up");
  const wait = lastRequest + delayMs + Math.random() * 1500 - Date.now();
  if (wait > 0) await sleep(wait);
  for (let attempt = 0; ; attempt++) {
    lastRequest = Date.now();
    let res;
    let problem;
    try {
      res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: binary ? "image/*" : "text/html,application/xml,application/json" },
        redirect: "follow", signal: AbortSignal.timeout(60000) });
      if (res.status === 429 || res.status >= 500) problem = `HTTP ${res.status}`;
    } catch (e) {
      problem = describeError(e);
    }
    if (!problem) {
      consecutiveFailures = 0;
      if (res.status === 404) throw new Error(`HTTP 404 for ${url}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      if (binary) return { bytes: Buffer.from(await res.arrayBuffer()), contentType: (res.headers.get("content-type") || "").split(";")[0] };
      return res.text();
    }
    if (attempt >= BACKOFF_SEC.length) {
      if (++consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) throw new StopRun(`the site keeps refusing requests (${problem})`);
      throw new Error(problem);
    }
    const retryAfter = Math.max(Number(res?.headers.get("retry-after")) || 0, BACKOFF_SEC[attempt]);
    console.warn(`  ${problem} from ${u.pathname.slice(0, 90)}, waiting ${retryAfter}s`);
    await sleep(retryAfter * 1000);
    // Go slower from here on after being throttled.
    delayMs = Math.min(delayMs * 1.5, 60000);
  }
}

async function loadRobotsFrom(base) {
  const res = await fetch(`${base}/robots.txt`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30000) }).catch((e) => ({ error: e }));
  if (res.error) throw new Error(describeError(res.error));
  if (res.status === 404) return parseRobots("");
  if (!res.ok) throw new Error(`robots.txt returned HTTP ${res.status}`);
  return parseRobots(await res.text(), "CleanCartRecipeImporter");
}

/** Picks the first MyPlate address whose robots.txt can be read, then the Internet Archive. */
async function loadRobots() {
  const failures = [];
  if (!ARCHIVE) for (const base of CANDIDATES) {
    try {
      const r = await loadRobotsFrom(base);
      BASE = base;
      if (failures.length) console.log(`Using ${base} (could not reach: ${failures.map((f) => f.base).join(", ")})`);
      return r;
    } catch (e) {
      failures.push({ base, reason: e.message });
      console.warn(`  ${base}/robots.txt: ${e.message}`);
    }
  }
  if (PINNED && !ARCHIVE) throw new Error("Could not read robots.txt from that address. Stopping to be safe.");
  if (!ARCHIVE) console.log("MyPlate.gov is offline (USDA retired it on 2026-01-07). Using the Internet Archive's copies.");
  try {
    const r = await loadRobotsFrom(WAYBACK);
    BASE = WAYBACK;
    ARCHIVE = true;
    return r;
  } catch (e) {
    throw new Error(`Could not read robots.txt from MyPlate or the Internet Archive (${e.message}). Stopping to be safe.`);
  }
}

// ---------- Internet Archive helpers ----------
const WAYBACK_RE = /^https?:\/\/web\.archive\.org\/web\/(\d{14})[a-z_]*\/(.+)$/;
/** The original myplate.gov URL behind an archive URL (or the URL itself). */
const originalOf = (u) => { const m = String(u).match(WAYBACK_RE); return m ? m[2].replace(/^http:/, "https:") : u; };
const timestampOf = (u) => String(u).match(WAYBACK_RE)?.[1] || null;
/** Where to download a page's photo: the live site, or the archive copy nearest the page's snapshot. */
const photoFetchUrl = (imageUrl, pageFetchUrl) => {
  if (!ARCHIVE) return toBase(imageUrl);
  return `${WAYBACK}/web/${timestampOf(pageFetchUrl) || "2025"}im_/${imageUrl}`;
};

/** Archived recipe pages, one per recipe, from the archive's index (CDX). */
async function discoverArchivedRecipes() {
  const cdx = `${WAYBACK}/cdx/search/cdx?url=www.myplate.gov/recipes/&matchType=prefix&output=json` +
    `&filter=statuscode:200&filter=mimetype:text/html&fl=original,timestamp&from=2022`;
  const rows = JSON.parse(await politeFetch(cdx)).slice(1);
  const latest = new Map(); // slug -> [original, timestamp]
  for (const [original, ts] of rows) {
    let u;
    try { u = new URL(original.replace(/^http:/, "https:")); } catch { continue; }
    const m = u.pathname.match(/^\/recipes\/([a-z0-9][a-z0-9-]*)\/?$/i);
    if (!m || u.search && !/^\?page=\d*$/.test(u.search)) continue;
    const slug = m[1].toLowerCase();
    if (!latest.has(slug) || latest.get(slug)[1] < ts) latest.set(slug, [`https://www.myplate.gov/recipes/${slug}`, ts]);
  }
  console.log(`Found ${latest.size} archived recipe pages.`);
  return [...latest.values()].map(([orig, ts]) => `${WAYBACK}/web/${ts}id_/${orig}`);
}

/** Recipe page URL on the address we're crawling (sitemaps on a mirror may list www.myplate.gov links). */
const onBase = (u) => { const x = new URL(u); return MYPLATE_HOSTS.has(x.host) || x.host === new URL(BASE).host ? BASE + x.pathname : null; };
/** Any MyPlate URL (pages, sitemaps, photos) moved onto the address we're crawling. */
const toBase = (u) => { const x = new URL(u); return MYPLATE_HOSTS.has(x.host) ? BASE + x.pathname + x.search : u; };
const canonicalUrl = (u) => CANONICAL + new URL(originalOf(u)).pathname;

/** Recipe URLs from the sitemap, falling back to the paged recipe listing. */
async function discoverRecipeUrls() {
  const found = new Set();
  try {
    const index = await politeFetch(`${BASE}/sitemap.xml`);
    const subMaps = [...index.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&")).filter((u) => /sitemap/i.test(u) && !/\/sitemap\.xml$/.test(u));
    for (const u of extractRecipeLinks(index, BASE, MYPLATE_HOSTS)) found.add(onBase(u));
    for (const sm of subMaps) {
      if (found.size >= LIMIT) break;
      const smUrl = toBase(sm);
      try { for (const u of extractRecipeLinks(await politeFetch(smUrl), BASE, MYPLATE_HOSTS)) found.add(onBase(u)); } catch (e) { console.warn(`  sitemap ${sm}: ${e.message}`); }
    }
  } catch (e) {
    console.warn(`  sitemap.xml unavailable (${e.message})`);
  }
  if (found.size) { console.log(`Found ${found.size} recipe links in the sitemap.`); return [...found]; }

  console.log("Reading the recipe listing pages instead…");
  for (let page = 0; page < MAX_LISTING_PAGES && found.size < LIMIT; page++) {
    let html;
    try { html = await politeFetch(`${BASE}/myplate-kitchen/recipes?page=${page}`); } catch (e) { console.warn(`  listing page ${page}: ${e.message}`); break; }
    const before = found.size;
    for (const u of extractRecipeLinks(html, BASE, MYPLATE_HOSTS)) found.add(onBase(u));
    console.log(`  listing page ${page}: ${found.size - before} new`);
    if (found.size === before) break;
  }
  return [...found];
}

const slugFromUrl = (u) => "myplate-" + new URL(originalOf(u)).pathname.split("/").filter(Boolean).pop().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 120);

const DATA_FILE = path.join(__dirname, "..", "data", "myplate-meals.json");
const PHOTO_DIR = path.join(__dirname, "..", "data", "meal-photos");
const PHOTO_WIDTH = 640;

async function readSeed() {
  try { return JSON.parse(await readFile(DATA_FILE, "utf8")); } catch { return { meals: [] }; }
}

/** Shrinks a photo to a small WebP so hundreds fit in the repo. Falls back to the original if sharp isn't installed. */
async function shrinkPhoto(bytes, contentType) {
  try {
    const { default: sharp } = await import("sharp");
    const out = await sharp(bytes).rotate().resize({ width: PHOTO_WIDTH, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
    return { bytes: out, ext: "webp" };
  } catch (e) {
    if (e.code !== "ERR_MODULE_NOT_FOUND") throw e;
    return { bytes, ext: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[contentType] || "jpg" };
  }
}

async function main() {
  console.log(`MyPlate Kitchen import${DRY ? " (dry run: nothing is saved)" : ""}`);
  robots = await loadRobots();
  console.log(`Reading from ${BASE}`);
  delayMs = Math.max(MIN_DELAY_SEC, ARCHIVE ? ARCHIVE_MIN_DELAY_SEC : 0, robots.crawlDelaySec || 0) * 1000;
  console.log(`robots.txt read. Waiting ${(delayMs / 1000).toFixed(0)}s+ between requests.`);
  if (!robots.isAllowed("/recipes/x")) throw new Error("robots.txt disallows /recipes/. Not importing.");

  const { buildMealRecord } = await import("../services/mealCatalog.js");
  const seed = await readSeed();
  const bySlug = new Map((seed.meals || []).map((m) => [m.slug, m]));

  let urls;
  if (opt("urls")) {
    urls = (await readFile(opt("urls"), "utf8")).split(/\s+/).filter((u) => /^https?:\/\//.test(u)).map((u) => onBase(u) || u);
  } else {
    urls = ARCHIVE ? await discoverArchivedRecipes() : await discoverRecipeUrls();
  }
  urls = urls.slice(0, LIMIT);
  console.log(`${urls.length} recipes to check.`);
  if (!DRY) await mkdir(PHOTO_DIR, { recursive: true });

  const report = { base: BASE, started_at: new Date().toISOString(), dry_run: DRY, imported: [], skipped_non_federal: [], skipped_robots: [], skipped_existing: 0, incomplete: [], errors: [] };
  let sinceSave = 0;
  for (const [n, url] of urls.entries()) {
    const slug = slugFromUrl(url);
    if (bySlug.has(slug) && !REFRESH) { report.skipped_existing++; continue; }
    process.stdout.write(`[${n + 1}/${urls.length}] ${url} … `);
    try {
      const page = parseRecipePage(await politeFetch(url), originalOf(url));
      const src = classifySource(page.source_name);
      if (!src.federal) {
        console.log(`skip (${src.reason}: ${page.source_name || "none"})`);
        report.skipped_non_federal.push({ url, title: page.title, source: page.source_name, reason: src.reason });
        continue;
      }
      if (!page.title || !page.ingredients.length) {
        console.log("skip (could not read title or ingredients)");
        report.incomplete.push({ url, title: page.title, missing: [!page.title && "title", !page.ingredients.length && "ingredients"].filter(Boolean) });
        continue;
      }
      const entry = {
        slug, title: page.title, description: page.description, servings: page.servings || 4,
        serving_size_g: page.serving_size_g, ingredients: page.ingredients, directions: page.directions,
        nutrition: page.nutrition, source_name: page.source_name, source_url: canonicalUrl(url),
        archive_url: ARCHIVE ? url.replace("id_/", "/") : undefined, photo: null,
      };
      // Parse now, so the report shows what the app will see.
      const record = buildMealRecord({ ...entry, origin: "myplate" });

      if (IMAGES && page.image_url) {
        try {
          const img = await politeFetch(photoFetchUrl(page.image_url, url), { binary: true });
          if (!/^image\/(jpeg|png|webp|gif)$/.test(img.contentType)) throw new Error(`not an image (${img.contentType})`);
          if (img.bytes.length > MAX_IMAGE_BYTES * 3) throw new Error(`image too large (${img.bytes.length} bytes)`);
          const small = await shrinkPhoto(img.bytes, img.contentType);
          entry.photo = `${slug}.${small.ext}`;
          if (!DRY) await writeFile(path.join(PHOTO_DIR, entry.photo), small.bytes);
        } catch (e) {
          if (e instanceof StopRun) throw e;
          report.incomplete.push({ url, title: page.title, missing: ["photo"], note: e.message });
        }
      } else if (IMAGES) {
        report.incomplete.push({ url, title: page.title, missing: ["photo"], note: "no photo found on the page" });
      }

      bySlug.set(slug, entry);
      report.imported.push({ slug, title: record.title, category: record.category, servings: record.servings,
        ingredients: record.ingredients.map((i) => `${i.raw}  →  ${i.name} [${i.aisle}${i.pantry ? ", pantry" : ""}]`),
        nutrition: record.nutrition, tags: record.tags, photo: entry.photo, source: page.source_name, url });
      console.log(`ok (${record.category}, ${record.ingredients.length} ingredients${entry.photo ? ", photo" : ""})`);
      if (!DRY && ++sinceSave >= 10) { await saveSeed(bySlug); sinceSave = 0; }
    } catch (e) {
      if (e instanceof StopRun) {
        console.log(`\nStopping early: ${e.message}. Progress is saved; run the import again to continue.`);
        report.stopped_early = e.message;
        break;
      }
      if (e.robots) { console.log("skip (robots.txt)"); report.skipped_robots.push(url); continue; }
      console.log(`error: ${e.message}`);
      report.errors.push({ url, error: e.message });
    }
  }
  if (!DRY) await saveSeed(bySlug);

  report.finished_at = new Date().toISOString();
  const outDir = path.join(__dirname, "..", "import-reports");
  await mkdir(outDir, { recursive: true });
  const file = path.join(outDir, `myplate-${report.started_at.replace(/[:.]/g, "-")}.json`);
  await writeFile(file, JSON.stringify(report, null, 2));
  const summary = `Imported ${report.imported.length}, skipped ${report.skipped_non_federal.length} non-federal, ` +
    `${report.skipped_existing} already imported, ${report.skipped_robots.length} blocked by robots.txt, ` +
    `${report.incomplete.length} incomplete, ${report.errors.length} errors.`;
  if (DRY) {
    console.log("\n--- Sample of parsed recipes ---");
    for (const r of report.imported.slice(0, 6)) console.log(JSON.stringify(r, null, 1));
    console.log("--- Skipped (non-federal) sources ---");
    for (const r of report.skipped_non_federal.slice(0, 40)) console.log(`  ${r.title}: ${r.source}`);
    for (const r of report.incomplete) console.log(`  incomplete: ${r.title || r.url} (${r.missing.join(", ")}${r.note ? `: ${r.note}` : ""})`);
  }
  console.log(`\n${summary}`);
  console.log(`Report: ${path.relative(process.cwd(), file)}`);
  if (!DRY) console.log(`Saved ${bySlug.size} recipes to data/myplate-meals.json and photos to data/meal-photos/.`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [`## MyPlate import${DRY ? " (dry run)" : ""}`, "", summary, "", "| Recipe | Category | Ingredients | Photo | Source |", "|---|---|---|---|---|",
      ...report.imported.map((r) => `| [${r.title}](${r.url}) | ${r.category} | ${r.ingredients.length} | ${r.photo ? "yes" : "no"} | ${r.source} |`)];
    await writeFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n", { flag: "a" });
  }
}

async function saveSeed(bySlug) {
  const meals = [...bySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug));
  await mkdir(path.dirname(DATA_FILE), { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify({
    source: "USDA MyPlate Kitchen (federal-source recipes only)", credit: "Recipe: USDA MyPlate Kitchen",
    updated_at: new Date().toISOString(), meals,
  }, null, 1) + "\n");
}

main().catch((e) => { console.error(e.message); process.exit(1); });
