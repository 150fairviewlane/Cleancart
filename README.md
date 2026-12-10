# CleanCart

Type a week of meals and grocery items. CleanCart expands meals into ingredients, finds each item at your local store, reads the labels, filters out the additives you ban, adjusts for your health profile, picks the healthiest option in stock, and builds one "Send all to cart" link.

Walmart is the first store. The code is built so more grocery chains can plug in later (see "Adding a store").

## Run it on Replit

1. Create a new Replit app and choose **Import from ZIP** (or upload these files into a blank Node.js Repl).
2. In the Replit workspace, open **Database** and create a **PostgreSQL** database. Replit adds `DATABASE_URL` for you.
3. Open **Tools > Secrets** and add:
   - `ANTHROPIC_API_KEY` (from the Claude Console). Without it, meals aren't expanded into ingredients and scores use built-in rules.
   - `SERPAPI_KEY` (from serpapi.com). Without it, the app runs in **demo mode** with made-up products.
   - `WALMART_AFFILIATE_ID` (optional, your Impact publisher id). Without it, the cart button says "(Preview link)".
4. Click **Run**. The first run installs packages, builds the frontend and creates the database tables.
5. To publish, click **Deploy** and pick **Autoscale**. The build and run commands are already set in `.replit`.

### Weekly reformulation monitor

Create a **Scheduled Deployment** with the run command `npm run monitor` on a weekly schedule. It uses the same secrets.

## How it works

| Step | File | What it does |
| --- | --- | --- |
| A. Parse | `services/listParser.js`, `services/claude.js` | Claude (`claude-haiku-5-5`, structured JSON output) expands meals, merges duplicates, assigns an aisle, sets a pack count, and tags each item as whole food or packaged. |
| B. Search | `retailers/walmart/api.js` | SerpApi Walmart search filtered by `store_id`. Keeps 8 in-stock results sold by Walmart. Results are cached for 24 hours. |
| Store lookup | `retailers/walmart/api.js` | SerpApi's Walmart engine filters by store, not ZIP, so ZIP codes are turned into nearby store numbers. |
| C. Vet | `services/ingredientVetter.js` | Only the top 4 candidates per item are looked up (8 if none pass). Ingredients come from the Walmart product page, then Open Food Facts by UPC, which also adds nutrition and allergens. Results are cached for 60 days per product and shared across stores by UPC. |
| Ban list | `services/banList.js` | Synonym map per category (for example "FD&C Red No. 40", "Allura Red", "E129" and "red 40 lake" all match Red 40). The user's toggles are sent with every request. |
| Score | `services/claude.js` (`RUBRIC`), `services/scoring.js` | Absolute 1 to 10 score from a fixed rubric, so cached scores stay comparable. Rule-based fallback when Claude is unavailable. |
| Health profile | `services/healthProfiles.js` | Data-driven rules per condition: exclude, score penalty, or warning. Shown on each card. |
| D. Cart | `retailers/walmart/cartLink.js` | Add-to-cart link with quantities and store, wrapped in the affiliate link when set. Splits into parts past 50 items. |
| Monitor | `jobs/reformulationMonitor.js` | Re-checks labels and flags "Newly Reformulated" only when the ingredient list actually changed (hash compare). News headlines only move products up the re-check queue. |

Results stream to the browser item by item (`POST /api/build-list` returns newline-delimited JSON).

### Product states

- **Verified**: ingredients found and checked.
- **Unverified**: no ingredient list found anywhere. Never treated as clean, always ranked last, and labeled "Check the package".
- **Out of stock**: products the store marks out of stock, or that can't be picked up or delivered from the chosen store, are never picked. When nothing clean is in stock, the item shows in-stock options that only break the ban list, each labeled with why. Allergen, diet and health-profile exclusions are never relaxed.
- **Whole food**: raw produce, meat or eggs. No label to check; health profile rules still apply to the name.

### Health profile

Conditions: celiac / gluten allergy, lactose intolerance, high blood pressure, high cholesterol / heart health, type 2 diabetes / prediabetes, gout, kidney disease (CKD), Crohn's / IBD, IBS (low-FODMAP), acid reflux (GERD), pregnancy, and taking warfarin. Plus 9 allergens and 4 diets.

The profile is saved only in the browser's localStorage. It is sent with each search but never stored on the server or logged. Thresholds are per 100 g, based on the UK FSA "high" front-of-pack levels. To add a condition, add an entry to `HEALTH_CONDITIONS` in `services/healthProfiles.js`.

## Adding a store

1. Create `retailers/<id>/index.js` that exports the adapter described in `retailers/types.js`: `findStores`, `search`, `getProductDetails`, `buildCartLinks`, `productUrl` and `isValidItemId`.
2. Register it in `retailers/index.js`.

The database keys products on `(retailer, retailer_item_id)` and shares vetting by UPC, so a product already vetted at Walmart is reused at the new store. The store picker appears in the UI as soon as there is more than one retailer.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Status, demo mode, cart mode |
| GET | `/api/options` | Ban categories, conditions, allergens, diets, retailers |
| GET | `/api/stores?retailer=walmart&zip=30301` | Nearby stores |
| POST | `/api/build-list` | Streams the list (rate limit: 20 per hour per IP) |
| POST | `/api/find-item` | "Find another" for one item: skips products already shown, or searches new words (60 per hour per IP) |
| POST | `/api/cart-link` | Rebuilds the cart link after swaps or quantity changes |
| POST | `/api/products/:retailer/:itemId/refresh` | "Label changed?" button (10 per hour per IP) |

## Costs and speed

A 20-item list makes about 20 searches and up to 80 product lookups the first time, fewer once the caches warm up. SerpApi calls run 4 at a time across all users, and 3 grocery items are processed in parallel. Change these in `services/config.js`.

## Known limits

- **Walmart's cart link is not an official API.** It uses the `affil.walmart.com/cart/addToCart?items=ID|QTY` format that affiliate tools use. If Walmart changes it, only `retailers/walmart/cartLink.js` needs updating. Test it with a real item before launch.
- **Terms of service.** SerpApi reads Walmart's public pages. For a commercial launch, the Walmart Affiliate API (through Impact) is the sanctioned route; it can replace `retailers/walmart/api.js` without touching the rest of the app.
- **Store lookup** reads store numbers from Google Maps listings through SerpApi. If none are found, users can type a store number.
- Health rules use label data and general guidelines. They are not medical advice, and the app says so.

## Development

```
npm install
npm run dev      # API on :3000 and Vite on :5173 with hot reload
npm test         # unit tests (ban list, health rules, cart link, reformulation)
```

## Visual meal picker

Users can pick meals from a photo grid (filter by category, search, set servings) instead of typing them.
Picked meals carry their own ingredient lists, so they skip the Claude expansion step. The text box stays
for anything not in the picker, and same-named items from both are merged.

- **Meals table**: `meals` holds title, category, servings, structured ingredients, nutrition per serving,
  allergens, diet flags, tags and the source credit. Photos are stored in `meal_images` (in the database,
  because Replit deployments don't keep files written at runtime) and served from `/api/meals/:slug/image`.
- **House staples**: `data/houseMeals.js` has 74 American staples (chicken parm, beef stew, meatloaf, tacos, chowder, enchiladas…).
  They're re-seeded on every start. Other meals show a "Photo coming soon" tile until a photo is added to
  `data/meal-photos/<slug>.webp` (or .jpg/.png).
- **House staple photos** come from Pexels and are committed in `data/meal-photos/<slug>.jpg`, with the
  photographer credit and Pexels link in `data/houseMealPhotos.json`; each card shows the credit. The
  "Fetch Pexels meal photos" GitHub Action downloads them (needs a `PEXELS_API_KEY` repository secret). To swap
  one, set its `photo_id` to the number at the end of a pexels.com/photo/… URL and push.
- **USDA MyPlate Kitchen import**: run the **Import MyPlate recipes** GitHub Action (Actions tab, Run workflow;
  leave "Dry run" ticked first). It reads robots.txt first and stops if it can't, waits at least 6 seconds between
  requests, and imports only recipes whose "Source:" is a federal agency with no university, extension, state or
  county partner. It writes `data/myplate-meals.json` and small WebP photos in `data/meal-photos/` and commits
  them. The report (including skipped recipes) is attached to the run. It is resumable; "refresh" re-imports.
  MyPlate meals show "Recipe: USDA MyPlate Kitchen".
- **Loading**: on every start the server loads house meals, `data/myplate-meals.json` and the photo files into the
  `meals` table, so deploying new data needs only a Pull and Run in Replit.
- **Health profile tags**: `POST /api/meals/fit` returns, per meal, tags that suit the profile
  (e.g. "Lower sodium" for high blood pressure), warnings, and allergen or diet conflicts.
