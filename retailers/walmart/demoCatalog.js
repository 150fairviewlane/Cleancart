// Demo data used when SERPAPI_KEY is not set, so the whole app can be tried
// without paid API keys. Products are made up and clearly labeled "Demo".
import { createHash } from "node:crypto";

const idFor = (s) => String(parseInt(createHash("md5").update(s).digest("hex").slice(0, 8), 16) % 900000000 + 100000000);

const VARIANTS = [
  { brand: "Demo Valley Organic", size: "64 oz", price: 7.98, was: 9.48, ingredients: (q) => `Organic ${q}, sea salt.`, upc: true },
  { brand: "Demo Great Value", size: "20 oz", price: 2.12, ingredients: (q) => `${q}, high fructose corn syrup, salt, natural flavors, soybean oil.`, upc: true },
  { brand: "Demo Bright Snacks", size: "15 oz", price: 3.27, ingredients: (q) => `${q}, sugar, FD&C Red No. 40, Yellow 5 Lake, citric acid.`, upc: true },
  { brand: "Demo Simple Kitchen", size: "10 oz", price: 1.84, was: 2.28, ingredients: (q) => `${q}, water, cane sugar, sunflower oil, salt, rosemary extract.`, upc: true },
  { brand: "Demo Lite Choice", size: "12 oz", price: 2.98, ingredients: (q) => `${q}, water, sucralose, acesulfame potassium, natural flavor.`, upc: true },
  { brand: "Demo Mystery Brand", size: "32 oz", price: 1.97, ingredients: () => null, upc: false },
];

const catalog = new Map();

// Inline SVG so demo mode needs no image host.
const demoImage = (label) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" rx="16" fill="#e8f5e9"/><text x="80" y="88" font-family="sans-serif" font-size="20" fill="#2e7d32" text-anchor="middle">${label}</text></svg>`);

// About one search in three has its clean options out of stock, so demo mode
// shows the out-of-stock flow.
const cleanOutOfStock = (q) => parseInt(createHash("md5").update(q).digest("hex").slice(0, 4), 16) % 3 === 0;

export function demoSearch(searchQuery) {
  const q = searchQuery.toLowerCase();
  const oos = cleanOutOfStock(q);
  return VARIANTS.map((v, i) => {
    const item_id = idFor(`${q}|${i}`);
    const product = {
      item_id,
      product_ref: null,
      title: `${v.brand} ${searchQuery}, ${v.size}`,
      price: v.price,
      was_price: v.was ?? null, // demo sale prices, to show the savings tags
      price_per_unit: null,
      thumbnail: demoImage(v.brand.split(" ")[1]),
      url: `https://www.walmart.com/ip/${item_id}`,
      sponsored: false,
      in_stock: !(oos && (i === 0 || i === 3)),
      rating: 4.2,
      demo: true,
    };
    catalog.set(item_id, {
      upc: v.upc ? `0${item_id}` : null,
      brand: v.brand,
      ingredients_text: v.ingredients(q),
      available: !(oos && (i === 0 || i === 3)),
    });
    return product;
  });
}

export function demoProduct(item_id) {
  return catalog.get(item_id) || null;
}

export function demoStores(zip) {
  return [
    { store_id: "5260", name: `Demo Walmart Supercenter (${zip})`, address: "100 Demo Blvd" },
    { store_id: "1849", name: `Demo Walmart Neighborhood Market (${zip})`, address: "42 Sample St" },
  ];
}
