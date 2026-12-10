// Weekly reformulation monitor. Run as a Replit Scheduled Deployment:
//   command: npm run monitor     schedule: weekly
//
// 1. News hint: reads Google News headlines about brands dropping HFCS, dyes or
//    artificial sweeteners. Claude names the brands; matching cached products
//    are queued for an early re-check. Headlines never change a product's data.
// 2. Re-check: re-reads labels for queued products and products close to their
//    60-day expiry. A product is marked "Newly Reformulated" only when its
//    ingredient list actually changed (ingredients hash differs).
import { pathToFileURL } from "node:url";
import { pool, query, initDb } from "../db/index.js";
import { config, demoMode } from "../services/config.js";
import { fetchJson } from "../services/limiter.js";
import { extractReformulatedBrands } from "../services/claude.js";
import { vetCandidates } from "../services/ingredientVetter.js";

const NEWS_QUERIES = [
  "drops high fructose corn syrup recipe",
  "removes artificial dyes food brand",
  "ditches artificial sweeteners new recipe",
  "removing synthetic food dyes brand",
];
const MAX_RECHECKS = Number(process.env.MONITOR_MAX_RECHECKS) || 150; // caps SerpApi spend per run
const MAX_ROWS_PER_BRAND = 40; // stops one brand-wide headline from flagging thousands of rows
const NEWS_LOOKBACK_DAYS = 10;

export function parseRssTitles(xml) {
  return [...xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<\/item>/g)]
    .map((m) => m[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim())
    .filter(Boolean);
}

async function fetchHeadlines() {
  const seen = new Set();
  const out = [];
  for (const q of NEWS_QUERIES) {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:${NEWS_LOOKBACK_DAYS}d`)}&hl=en-US&gl=US&ceid=US:en`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": "CleanCart/1.0" } });
      for (const title of parseRssTitles(await res.text())) {
        if (!seen.has(title)) { seen.add(title); out.push({ title }); }
      }
    } catch (err) {
      console.warn(`[monitor] news query failed (${q}): ${err.message}`);
    }
  }
  return out.slice(0, 80);
}

async function queueFromNews() {
  if (!config.hasClaude) {
    console.log("[monitor] ANTHROPIC_API_KEY not set, skipping news hints");
    return [];
  }
  const headlines = await fetchHeadlines();
  console.log(`[monitor] ${headlines.length} headlines`);
  const mentions = await extractReformulatedBrands(headlines);
  const brands = [];
  for (const m of mentions) {
    const headline = headlines[m.headline_index]?.title || m.change;
    // Only queue when the brand name actually appears in the headline (guards against invented brands).
    if (!headline.toLowerCase().includes(m.brand.toLowerCase())) continue;
    const params = [m.brand, `News: ${headline}`.slice(0, 500), MAX_ROWS_PER_BRAND];
    let filter = "";
    if (m.product_hint) { filter = "AND title ILIKE $4"; params.push(`%${m.product_hint}%`); }
    const r = await query(
      `UPDATE vetted_products SET recheck_hint = $2
        WHERE (retailer, retailer_item_id) IN (
          SELECT retailer, retailer_item_id FROM vetted_products
           WHERE (LOWER(brand) = LOWER($1) OR title ILIKE '%' || $1 || '%') ${filter}
           ORDER BY last_vetted_at ASC LIMIT $3)`,
      params
    );
    console.log(`[monitor] ${m.brand}: queued ${r.rowCount} products (${m.change})`);
    if (r.rowCount) brands.push(m.brand);
  }
  return brands;
}

async function recheckProducts() {
  if (demoMode()) {
    console.log("[monitor] demo mode (no SERPAPI_KEY), skipping label re-checks");
    return { rechecked: 0, reformulated: 0 };
  }
  const due = await query(
    `SELECT retailer, retailer_item_id AS item_id, product_ref, title FROM vetted_products
      WHERE recheck_hint IS NOT NULL OR last_vetted_at < NOW() - make_interval(days => $1)
      ORDER BY (recheck_hint IS NOT NULL) DESC, last_vetted_at ASC LIMIT $2`,
    [config.vettingTtlDays - 7, MAX_RECHECKS]
  );
  const startedAt = new Date();
  // Expire them so vetCandidates re-reads the label and compares hashes.
  for (const row of due.rows) {
    await query(`UPDATE vetted_products SET last_vetted_at = NOW() - INTERVAL '1000 days' WHERE retailer = $1 AND retailer_item_id = $2`, [row.retailer, row.item_id]);
  }
  const byRetailer = Map.groupBy(due.rows, (r) => r.retailer);
  for (const [retailer, rows] of byRetailer) {
    for (let i = 0; i < rows.length; i += config.candidatesToVet) {
      await vetCandidates(retailer, rows.slice(i, i + config.candidatesToVet));
    }
  }
  const changed = await query(`SELECT COUNT(*)::int AS n FROM vetted_products WHERE reformulated_at >= $1`, [startedAt]);
  return { rechecked: due.rows.length, reformulated: changed.rows[0].n };
}

async function main() {
  await initDb();
  const brands = await queueFromNews().catch((err) => { console.error("[monitor] news step failed:", err.message); return []; });
  const { rechecked, reformulated } = await recheckProducts();
  await query(`INSERT INTO monitor_runs (rechecked, reformulated, news_brands) VALUES ($1, $2, $3)`, [rechecked, reformulated, brands]);
  console.log(`[monitor] done: ${rechecked} re-checked, ${reformulated} reformulated, news brands: ${brands.join(", ") || "none"}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main()
  .catch((err) => { console.error("[monitor] failed:", err); process.exitCode = 1; })
  .finally(() => pool.end());
