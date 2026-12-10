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
