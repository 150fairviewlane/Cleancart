-- CleanCart schema. Safe to run on every start (idempotent).

-- One row per Walmart product we have vetted. Rows older than 60 days are
-- re-vetted on the next search, so reformulated products refresh themselves.
-- Keyed by (retailer, retailer_item_id). UPC is the shared identity across
-- retailers, so a product vetted at one store is reused at another.
CREATE TABLE IF NOT EXISTS vetted_products (
  retailer            VARCHAR(30) NOT NULL,  -- walmart, kroger, ...
  retailer_item_id    VARCHAR(50) NOT NULL,  -- Walmart: us_item_id
  product_ref         VARCHAR(50),           -- Walmart: product_id
  upc                 VARCHAR(32),
  title               TEXT NOT NULL,
  brand               VARCHAR(120),
  ingredients_text    TEXT,
  ingredients_hash    CHAR(64),             -- sha256 of normalized ingredients
  ingredients_source  VARCHAR(20),          -- walmart | openfoodfacts | none
  vetting_status      VARCHAR(12) NOT NULL DEFAULT 'unverified', -- verified | unverified
  detected_additives  TEXT[] NOT NULL DEFAULT '{}',  -- additive keys found (any category)
  allergens           TEXT[] NOT NULL DEFAULT '{}',  -- e.g. milk, gluten, soy
  diet_flags          TEXT[] NOT NULL DEFAULT '{}',  -- e.g. gluten_free, dairy_free, vegan
  labels              TEXT[] NOT NULL DEFAULT '{}',  -- Open Food Facts label tags, e.g. en:organic
  nutrition           JSONB,                -- per 100g: sugars_g, sodium_mg, ...
  health_score        INTEGER,              -- absolute 1-10 rubric score
  win_reason          TEXT,
  reformulated_note   TEXT,                 -- e.g. "Dropped high-fructose corn syrup"
  reformulated_at     TIMESTAMPTZ,
  recheck_hint        TEXT,                 -- news headline that triggered an early recheck
  last_vetted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (retailer, retailer_item_id)
);

CREATE INDEX IF NOT EXISTS idx_vetted_products_upc ON vetted_products (upc);
CREATE INDEX IF NOT EXISTS idx_vetted_products_brand ON vetted_products (LOWER(brand));
CREATE INDEX IF NOT EXISTS idx_vetted_products_last_vetted ON vetted_products (last_vetted_at);

-- Short-lived cache of SerpApi search results, to keep API costs down.
CREATE TABLE IF NOT EXISTS search_cache (
  cache_key   TEXT PRIMARY KEY,             -- "{retailer}|{store_id}|{normalized query}"
  results     JSONB NOT NULL,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ZIP code to nearby stores, per retailer.
CREATE TABLE IF NOT EXISTS store_lookup_cache (
  retailer    VARCHAR(30) NOT NULL,
  zip_code    VARCHAR(10) NOT NULL,
  stores      JSONB NOT NULL,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (retailer, zip_code)
);

-- Log of reformulation monitor runs.
CREATE TABLE IF NOT EXISTS monitor_runs (
  id            SERIAL PRIMARY KEY,
  ran_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rechecked     INTEGER NOT NULL DEFAULT 0,
  reformulated  INTEGER NOT NULL DEFAULT 0,
  news_brands   TEXT[] NOT NULL DEFAULT '{}',
  notes         TEXT
);

-- Meal catalog for the visual meal picker. Each meal carries a structured
-- ingredient list, so picked meals skip the Claude expansion step.
--   origin = 'myplate' : imported by scripts/importMyPlate.js (federal sources only)
--   origin = 'house'   : our own staples, seeded from data/houseMeals.js
CREATE TABLE IF NOT EXISTS meals (
  slug           VARCHAR(140) PRIMARY KEY,   -- e.g. myplate-beef-stew, house-chicken-parmesan
  origin         VARCHAR(20) NOT NULL,       -- myplate | house
  title          TEXT NOT NULL,
  category       VARCHAR(40) NOT NULL,       -- see services/mealCatalog.js MEAL_CATEGORIES
  description    TEXT,
  servings       INTEGER NOT NULL DEFAULT 4, -- servings the ingredient amounts make
  serving_size_g INTEGER,                    -- grams per serving, when the source gives it
  ingredients    JSONB NOT NULL,             -- [{raw, name, search_query, quantity, unit, aisle, kind, pantry, optional}]
  directions     JSONB NOT NULL DEFAULT '[]',
  nutrition      JSONB,                      -- per serving: calories, sodium_mg, ...
  allergens      TEXT[] NOT NULL DEFAULT '{}',
  diet_flags     TEXT[] NOT NULL DEFAULT '{}',
  tags           TEXT[] NOT NULL DEFAULT '{}', -- lower_sodium, high_protein, ...
  source_name    TEXT,                       -- the recipe's own "Source:" text
  source_url     TEXT,
  credit         TEXT,                       -- shown on the card, e.g. "Recipe: USDA MyPlate Kitchen"
  has_image      BOOLEAN NOT NULL DEFAULT FALSE,
  image_credit   TEXT,
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  imported_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meals_category ON meals (category);

-- Meal photos live in the database (not on disk), because Replit
-- deployments do not keep files written at runtime.
CREATE TABLE IF NOT EXISTS meal_images (
  slug          VARCHAR(140) PRIMARY KEY REFERENCES meals(slug) ON DELETE CASCADE,
  content_type  VARCHAR(40) NOT NULL,
  bytes         BYTEA NOT NULL,
  sha256        CHAR(64) NOT NULL,
  original_url  TEXT,
  fetched_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Photo file in data/meal-photos/, set on startup from the files present.
ALTER TABLE meals ADD COLUMN IF NOT EXISTS image_path TEXT;
