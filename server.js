import express from "express";
import { rateLimit } from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { initDb, pool } from "./db/index.js";
import { config, demoMode } from "./services/config.js";
import { findStores } from "./services/retailerService.js";
import { getRetailer, listRetailers, DEFAULT_RETAILER } from "./retailers/index.js";
import { healthConditionOptions } from "./services/healthProfiles.js";
import { runPipeline, validateBuildRequest } from "./services/pipeline.js";
import { findItemRouter } from "./routes/findItem.js";
import { expireProduct } from "./services/ingredientVetter.js";
import { BAN_CATEGORIES, DEFAULT_BANS } from "./services/banList.js";
import { DIETS, ALLERGENS } from "./services/dietFilters.js";
import { listMeals, getMealImage, seedMeals, PHOTO_DIR } from "./services/mealStore.js";
import { MEAL_CATEGORIES, TAG_LABELS, mealFit } from "./services/mealCatalog.js";
import { sanitizeConditions } from "./services/healthProfiles.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set("trust proxy", 1); // Replit sits behind a proxy; needed for per-IP rate limits
app.use(express.json({ limit: "50kb" }));

// ---------- Rate limits ----------
const buildLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many lists this hour. Please try again later." } });
const refreshLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many label refresh requests. Please try again later." } });
const lightLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false });

// ---------- API ----------
app.get("/api/health", async (_req, res) => {
  const db = await pool.query("SELECT 1").then(() => "ok", (e) => e.message);
  res.json({ ok: db === "ok", db, demoMode: demoMode(), claude: config.hasClaude, cartMode: config.affiliateId ? "live" : "mock" });
});

app.get("/api/options", (_req, res) => {
  res.json({
    bans: BAN_CATEGORIES.map(({ key, label, description }) => ({ key, label, description, default: DEFAULT_BANS.includes(key) })),
    diets: DIETS, allergens: ALLERGENS, conditions: healthConditionOptions(),
    retailers: listRetailers(), defaultRetailer: DEFAULT_RETAILER, demoMode: demoMode(),
  });
});

app.get("/api/stores", lightLimiter, async (req, res) => {
  try {
    res.json({ stores: await findStores(String(req.query.retailer || DEFAULT_RETAILER), String(req.query.zip || "")) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Streams newline-delimited JSON so results appear as each item finishes.
app.post("/api/build-list", buildLimiter, async (req, res) => {
  const { error, value } = validateBuildRequest(req.body);
  if (error) return res.status(400).json({ error });

  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no");
  let closed = false;
  res.on("close", () => { closed = true; });
  const send = (event) => { if (!closed) res.write(JSON.stringify(event) + "\n"); };

  try {
    await runPipeline(value, send, () => closed);
  } catch (err) {
    console.error("[build-list]", err);
    send({ type: "error", error: "Something went wrong while building your list. Please try again." });
  }
  res.end();
});

// ---------- Meal picker ----------
app.get("/api/meals", lightLimiter, async (_req, res) => {
  try {
    const meals = await listMeals();
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({
      categories: MEAL_CATEGORIES,
      tagLabels: TAG_LABELS,
      meals: meals.map(({ ingredients, ...m }) => ({
        ...m, ingredient_names: ingredients.filter((i) => !i.pantry).map((i) => i.name),
      })),
    });
  } catch (err) {
    console.error("[meals]", err.message);
    res.status(500).json({ error: "Could not load meals." });
  }
});

// The health profile stays in the browser; it is sent in the body, never the URL.
app.post("/api/meals/fit", lightLimiter, async (req, res) => {
  const pick = (arr, allowed) => (Array.isArray(arr) ? arr.filter((k) => allowed.some((a) => a.key === k)) : []);
  const profile = {
    conditions: sanitizeConditions(req.body?.conditions),
    allergens: pick(req.body?.allergens, ALLERGENS),
    diets: pick(req.body?.diets, DIETS),
  };
  try {
    const meals = await listMeals();
    res.json({ fit: Object.fromEntries(meals.map((m) => [m.slug, mealFit(m, profile)])) });
  } catch (err) {
    console.error("[meals/fit]", err.message);
    res.status(500).json({ error: "Could not check meals." });
  }
});

app.get("/api/meals/:slug/image", async (req, res) => {
  if (!/^[a-z0-9-]{1,140}$/.test(req.params.slug)) return res.status(400).end();
  const img = await getMealImage(req.params.slug).catch(() => null);
  if (!img) return res.status(404).end();
  const etag = `"${img.sha256.slice(0, 16)}"`;
  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", "public, max-age=604800, immutable");
  if (req.headers["if-none-match"] === etag) return res.status(304).end();
  res.type(img.content_type).send(img.bytes);
});

app.use(findItemRouter);

app.post("/api/cart-link", lightLimiter, (req, res) => {
  let retailer;
  try { retailer = getRetailer(req.body?.retailer || DEFAULT_RETAILER); } catch (e) { return res.status(400).json({ error: e.message }); }
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [];
  const storeId = /^\d{1,8}$/.test(req.body?.storeId || "") ? req.body.storeId : undefined;
  res.json(retailer.buildCartLinks(items.map((i) => ({ item_id: String(i.item_id), qty: Number(i.qty) || 1 })), { storeId }));
});

app.post("/api/products/:retailer/:itemId/refresh", refreshLimiter, async (req, res) => {
  let retailer;
  try { retailer = getRetailer(req.params.retailer); } catch (e) { return res.status(400).json({ error: e.message }); }
  const id = req.params.itemId;
  if (!retailer.isValidItemId(id)) return res.status(400).json({ error: "Invalid product id" });
  const found = await expireProduct(retailer.id, id);
  res.json({ ok: true, expired: found, message: found ? "We'll re-check this label on your next search." : "Product not in cache yet." });
});

// Meal photos committed with the app (data/meal-photos/).
app.use("/meal-photos", express.static(PHOTO_DIR, { maxAge: "7d", fallthrough: false }));

// ---------- Frontend ----------
const dist = path.join(__dirname, "client", "dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const port = Number(process.env.PORT) || 3000;
await initDb();
await seedMeals().then(
  (n) => console.log(`[meals] loaded ${n.house} house meals, ${n.myplate} MyPlate recipes, ${n.photos} photos`),
  (e) => console.error("[meals] seed failed:", e.message)
);
app.listen(port, "0.0.0.0", () => {
  console.log(`CleanCart API on :${port}${demoMode() ? " (demo mode: SERPAPI_KEY not set)" : ""}`);
});
