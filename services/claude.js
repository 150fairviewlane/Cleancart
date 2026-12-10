// All Claude calls live here. Each one uses structured outputs (a Zod schema),
// so the reply is validated JSON and never needs regex cleanup.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { config } from "./config.js";

let client;
function getClient() {
  if (!config.hasClaude) throw new Error("ANTHROPIC_API_KEY is not set");
  client ??= new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  return client;
}

async function parseWith(schema, { system, prompt, maxTokens = 8000, effort = "low" }) {
  const response = await getClient().messages.parse({
    model: config.model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: prompt }],
    output_config: { format: zodOutputFormat(schema), effort },
  });
  if (response.stop_reason === "refusal") throw new Error("Claude declined this request");
  if (response.stop_reason === "max_tokens") throw new Error("Claude reply was cut off (max_tokens)");
  if (!response.parsed_output) throw new Error("Claude reply did not match the schema");
  return response.parsed_output;
}

// ---------- Step A: grocery list parser ----------

export const AISLES = [
  "Produce", "Meat & Seafood", "Dairy & Eggs", "Bakery & Bread", "Pantry",
  "Canned & Jarred", "Pasta, Rice & Grains", "Condiments & Sauces", "Spices & Baking",
  "Snacks", "Frozen", "Beverages", "Breakfast & Cereal", "Deli", "Other",
];

const ParsedList = z.object({
  items: z.array(
    z.object({
      name: z.string().describe("Short grocery item name, e.g. 'boneless chicken breast'"),
      search_query: z.string().describe("Best Walmart search phrase for this item"),
      category: z.enum(AISLES),
      kind: z.enum(["whole_food", "packaged"]).describe(
        "whole_food = single-ingredient fresh food with no label to check (raw produce, raw meat, eggs). packaged = anything with an ingredient list"
      ),
      quantity_text: z.string().describe("Human amount, e.g. '2 lbs' or '1 jar'"),
      pack_count: z.number().int().describe("Whole number of store packages to buy, at least 1"),
      from_meals: z.array(z.string()).describe("Meals that need this item; empty for standalone items"),
    })
  ),
  pantry_staples_assumed: z.array(z.string()).describe("Staples left out because most kitchens have them (salt, pepper, water)"),
});

const PARSER_SYSTEM = `You turn a weekly meal plan into a Walmart grocery list.
The input mixes meal names (expand each into its ingredients for about 4 servings) and standalone grocery items (keep as-is).
Rules:
- Merge duplicates across meals into one item and add up the amounts.
- pack_count is the number of store packages to buy (e.g. 2 lbs chicken -> 1 family pack; 3 cans of tomatoes -> 3). Never 0.
- Leave out salt, pepper, water and cooking oil unless the user listed them; name what you left out in pantry_staples_assumed.
- search_query should be generic (no brand), e.g. "shredded mozzarella cheese".
- Respect any dietary notes the user gives (e.g. "gluten-free").`;

export async function parseGroceryList(rawInput, { diet = [] } = {}) {
  const dietNote = diet.length ? `\nDietary needs: ${diet.join(", ")}.` : "";
  const out = await parseWith(ParsedList, {
    system: PARSER_SYSTEM,
    prompt: `Meals and items:\n${rawInput}${dietNote}`,
  });
  out.items = out.items.slice(0, config.maxItemsPerList).map((i) => ({
    ...i,
    pack_count: Math.max(1, Math.min(24, Math.round(i.pack_count || 1))),
  }));
  return out;
}

// ---------- Step C: absolute health scoring ----------

export const RUBRIC = `Score each product from 1 to 10 against this fixed rubric. Judge each product on its own, never relative to the others.
Start at 10 and subtract:
- Added sugar: -1 if any added sugar appears in the first 3 ingredients; -1 more if sugars exceed 10 g per 100 g (for drinks, 5 g per 100 ml).
- Sodium: -1 if sodium exceeds 600 mg per 100 g.
- Processing: -1 for each of: hydrogenated or interesterified oils; artificial flavors; synthetic preservatives (BHA, BHT, TBHQ, sodium benzoate, potassium sorbate, nitrites); emulsifiers/gums beyond 2; "modified" starches. Max -3.
- Flagged additives: -1 for each of: artificial dyes; artificial sweeteners; high-fructose corn syrup. Max -3.
- Ingredient count: -1 if more than 10 ingredients, -2 if more than 20.
- Refined grains as the first ingredient where a whole-grain version exists: -1.
Add back +1 (max 10) if organic certified or the list is 3 or fewer whole-food ingredients.
Never go below 1. If ingredients are missing, score from the title and nutrition only and cap at 6.`;

const Scores = z.object({
  scores: z.array(
    z.object({
      item_id: z.string(),
      health_score: z.number().int(),
      win_reason: z.string().describe("One plain sentence on why this product scores as it does. No medical claims."),
    })
  ),
});

export async function scoreProducts(products) {
  if (!products.length) return [];
  const listing = products
    .map((p) =>
      JSON.stringify({
        item_id: p.item_id,
        title: p.title,
        ingredients: p.ingredients_text || null,
        nutrition_per_100g: p.nutrition || null,
      })
    )
    .join("\n");
  const out = await parseWith(Scores, {
    system: RUBRIC,
    prompt: `Score every product below. Return one entry per item_id.\n${listing}`,
    effort: "medium",
  });
  return out.scores.map((s) => ({ ...s, health_score: Math.max(1, Math.min(10, s.health_score)) }));
}

// ---------- Phase 4: brands named in reformulation news ----------

const NewsBrands = z.object({
  mentions: z.array(
    z.object({
      brand: z.string().describe("Food or beverage brand exactly as named in the headline"),
      product_hint: z.string().describe("Product line named, or empty string if brand-wide"),
      change: z.string().describe("What was removed, e.g. 'high-fructose corn syrup'"),
      headline_index: z.number().int(),
    })
  ),
});

export async function extractReformulatedBrands(headlines) {
  if (!headlines.length) return [];
  const out = await parseWith(NewsBrands, {
    system: `You read news headlines and list food or beverage brands that the headline says removed or will remove high-fructose corn syrup, artificial dyes, or artificial sweeteners.
Only include a brand when the headline names it. Never guess. Skip opinion pieces, policy news without a named brand, and brands adding these ingredients.`,
    prompt: headlines.map((h, i) => `${i}. ${h.title}`).join("\n"),
  });
  return out.mentions;
}
