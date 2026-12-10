// Step A wrapper: Claude parser, with a simple fallback when no API key is set.
import { config } from "./config.js";
import { parseGroceryList } from "./claude.js";

export async function parseList(rawInput, opts = {}) {
  if (config.hasClaude) {
    try {
      return { ...(await parseGroceryList(rawInput, opts)), parser: "claude" };
    } catch (err) {
      console.error("[parser] Claude parse failed, using fallback:", err.message);
    }
  }
  return { ...fallbackParse(rawInput), parser: "fallback" };
}

// Splits on commas and new lines. It cannot expand meals into ingredients.
export function fallbackParse(rawInput) {
  const seen = new Map();
  for (const part of rawInput.split(/[,\n;]+/)) {
    const name = part.trim().replace(/^[-*•\d.)\s]+/, "");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) seen.get(key).pack_count += 1;
    else
      seen.set(key, {
        name, search_query: name, category: "Other", kind: "packaged",
        quantity_text: "1", pack_count: 1, from_meals: [],
      });
  }
  return { items: [...seen.values()].slice(0, config.maxItemsPerList), pantry_staples_assumed: [] };
}
