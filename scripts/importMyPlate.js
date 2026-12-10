#!/usr/bin/env node
// One-time import of USDA MyPlate Kitchen recipes into the meals table.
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
// - Photos are downloaded once and stored in the database. Nothing is hotlinked.
// - Already-imported recipes are skipped unless --refresh, so the run can be stopped and resumed.
//
// Options: --dry-run  --limit N  --refresh  --urls FILE  --delay SECONDS  --base URL  --no-images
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

async function politeFetch(url, { binary = false } = {}) {
  const u = new URL(url);
  if ((u.host === new URL(BASE).host || MYPLATE_HOSTS.has(u.host)) && !robots.isAllowed(u.pathname + u.search)) {
    throw Object.assign(new Error(`robots.txt disallows ${u.pathname}`), { robots: true });
  }
  const wait = lastRequest + delayMs + Math.random() * 1500 - Date.now();
  if (wait > 0) await sleep(wait);
  for (let attempt = 1; ; attempt++) {
    lastRequest = Date.now();
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: binary ? "image/*" : "text/html,application/xml" }, redirect: "follow", signal: AbortSignal.timeout(60000) })
      .catch((e) => { throw new Error(describeError(e)); });
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      const retryAfter = Number(res.headers.get("retry-after")) || 30 * attempt;
      console.warn(`  ${res.status} from ${u.pathname}, waiting ${retryAfter}s`);
      await sleep(retryAfter * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    if (binary) return { bytes: Buffer.from(await res.arrayBuffer()), contentType: (res.headers.get("content-type") || "").split(";")[0] };
    return res.text();
  }
}

async function loadRobotsFrom(base) {
  const res = await fetch(`${base}/robots.txt`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30000) }).catch((e) => ({ error: e }));
  if (res.error) throw new Error(describeError(res.error));
  if (res.status === 404) return parseRobots("");
  if (!res.ok) throw new Error(`robots.txt returned HTTP ${res.status}`);
  return parseRobots(await res.text(), "CleanCartRecipeImporter");
}

/** Picks the first MyPlate address whose robots.txt can be read. */
async function loadRobots() {
  const failures = [];
  for (const base of CANDIDATES) {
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
  throw new Error("Could not read robots.txt from any MyPlate address. Stopping to be safe.");
}

/** Recipe page URL on the address we're crawling (sitemaps on a mirror may list www.myplate.gov links). */
const onBase = (u) => { const x = new URL(u); return MYPLATE_HOSTS.has(x.host) || x.host === new URL(BASE).host ? BASE + x.pathname : null; };
/** Any MyPlate URL (pages, sitemaps, photos) moved onto the address we're crawling. */
const toBase = (u) => { const x = new URL(u); return MYPLATE_HOSTS.has(x.host) ? BASE + x.pathname + x.search : u; };
const canonicalUrl = (u) => CANONICAL + new URL(u).pathname;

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

const slugFromUrl = (u) => "myplate-" + new URL(u).pathname.split("/").filter(Boolean).pop().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 120);

async function main() {
  console.log(`MyPlate Kitchen import${DRY ? " (dry run)" : ""}`);
  robots = await loadRobots();
  console.log(`Reading from ${BASE}`);
  delayMs = Math.max(MIN_DELAY_SEC, robots.crawlDelaySec || 0) * 1000;
  console.log(`robots.txt read. Waiting ${(delayMs / 1000).toFixed(0)}s+ between requests.`);
  if (!robots.isAllowed("/recipes/x")) throw new Error("robots.txt disallows /recipes/. Not importing.");

  let db = null;
  if (!DRY) {
    db = await import("../db/index.js");
    await db.initDb();
  }
  const store = await import("../services/mealStore.js");
  const { query } = db || {};

  let urls;
  if (opt("urls")) {
    urls = (await readFile(opt("urls"), "utf8")).split(/\s+/).filter((u) => /^https?:\/\//.test(u)).map((u) => onBase(u) || u);
  } else {
    urls = await discoverRecipeUrls();
  }
  urls = urls.slice(0, LIMIT);
  console.log(`${urls.length} recipes to check.`);

  const existing = new Set();
  if (!DRY && !REFRESH) {
    const { rows } = await query(`SELECT slug FROM meals WHERE origin = 'myplate'`);
    rows.forEach((r) => existing.add(r.slug));
  }

  const report = { base: BASE, started_at: new Date().toISOString(), dry_run: DRY, imported: [], skipped_non_federal: [], skipped_robots: [], skipped_existing: 0, incomplete: [], errors: [] };
  for (const [n, url] of urls.entries()) {
    const slug = slugFromUrl(url);
    if (existing.has(slug)) { report.skipped_existing++; continue; }
    process.stdout.write(`[${n + 1}/${urls.length}] ${url} … `);
    try {
      const page = parseRecipePage(await politeFetch(url), url);
      const src = classifySource(page.source_name);
      if (!src.federal) {
        console.log(`skip (${src.reason})`);
        report.skipped_non_federal.push({ url, title: page.title, source: page.source_name, reason: src.reason });
        continue;
      }
      if (!page.title || !page.ingredients.length) {
        console.log("skip (could not read title or ingredients)");
        report.incomplete.push({ url, title: page.title, missing: [!page.title && "title", !page.ingredients.length && "ingredients"].filter(Boolean) });
        continue;
      }
      const record = store.buildMealRecord({
        slug, origin: "myplate", title: page.title, description: page.description, servings: page.servings || 4,
        serving_size_g: page.serving_size_g, ingredients: page.ingredients, directions: page.directions,
        nutrition: page.nutrition, source_name: page.source_name, source_url: canonicalUrl(url), credit: store.MYPLATE_CREDIT,
      });

      let image = null;
      if (IMAGES && page.image_url) {
        try {
          image = await politeFetch(toBase(page.image_url), { binary: true });
          if (!/^image\/(jpeg|png|webp|gif)$/.test(image.contentType)) throw new Error(`not an image (${image.contentType})`);
          if (image.bytes.length > MAX_IMAGE_BYTES) throw new Error(`image too large (${image.bytes.length} bytes)`);
        } catch (e) {
          report.incomplete.push({ url, title: page.title, missing: ["photo"], note: e.message });
          image = null;
        }
      }

      if (!DRY) {
        await store.upsertMeal(record);
        if (image) await store.saveMealImage(slug, image.bytes, image.contentType, { originalUrl: page.image_url, credit: "USDA MyPlate Kitchen" });
      }
      report.imported.push({ slug, title: record.title, category: record.category, ingredients: record.ingredients.length,
        nutrition: Boolean(record.nutrition), photo: Boolean(image), source: page.source_name, url });
      console.log(`ok (${record.category}, ${record.ingredients.length} ingredients${image ? ", photo" : ""})`);
    } catch (e) {
      if (e.robots) { console.log("skip (robots.txt)"); report.skipped_robots.push(url); continue; }
      console.log(`error: ${e.message}`);
      report.errors.push({ url, error: e.message });
    }
  }

  report.finished_at = new Date().toISOString();
  const outDir = path.join(__dirname, "..", "import-reports");
  await mkdir(outDir, { recursive: true });
  const file = path.join(outDir, `myplate-${report.started_at.replace(/[:.]/g, "-")}.json`);
  await writeFile(file, JSON.stringify(report, null, 2));
  console.log(`\nImported ${report.imported.length}, skipped ${report.skipped_non_federal.length} non-federal, ` +
    `${report.skipped_existing} already imported, ${report.skipped_robots.length} blocked by robots.txt, ${report.incomplete.length} incomplete, ${report.errors.length} errors.`);
  console.log(`Report: ${path.relative(process.cwd(), file)}`);
  if (db) await db.pool.end();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
