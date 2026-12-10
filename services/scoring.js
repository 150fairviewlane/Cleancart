// Rule-based version of the Claude rubric (services/claude.js RUBRIC). Used when
// ANTHROPIC_API_KEY is missing or a Claude call fails, so scores always exist.
import { detectAdditives } from "./banList.js";
const ADDED_SUGAR = /\b(sugar|corn syrup|dextrose|fructose|glucose|sucrose|honey|agave|molasses|syrup|cane juice|maltodextrin)\b/;
const PROCESSING = [
  /hydrogenated|interesterified/,
  /artificial flavou?r/,
  /\b(bha|bht|tbhq|sodium benzoate|potassium sorbate|sodium nitrite)\b/,
  /\bmodified (food |corn )?starch\b/,
];

export function heuristicScore({ ingredients_text, nutrition, title }) {
  const text = String(ingredients_text || "").toLowerCase();
  const parts = text.split(/,(?![^()]*\))/).map((s) => s.trim()).filter(Boolean);
  let score = 10;
  const notes = [];
  if (parts.slice(0, 3).some((p) => ADDED_SUGAR.test(p))) { score -= 1; notes.push("added sugar near the top"); }
  if (nutrition?.sugars_g > 10) { score -= 1; notes.push("high sugar"); }
  if (nutrition?.sodium_mg > 600) { score -= 1; notes.push("high sodium"); }
  const proc = PROCESSING.filter((re) => re.test(text)).length + (((text.match(/\b(gum|lecithin|mono- and diglycerides|polysorbate)\b/g) || []).length > 2) ? 1 : 0);
  if (proc) { score -= Math.min(3, proc); notes.push("processed additives"); }
  const flagged = new Set(detectAdditives(text).map((d) => d.split(":")[0]));
  if (flagged.size) { score -= Math.min(3, flagged.size); notes.push("flagged additives"); }
  if (parts.length > 20) { score -= 2; notes.push(`${parts.length} ingredients`); }
  else if (parts.length > 10) { score -= 1; notes.push(`${parts.length} ingredients`); }
  if (/^(enriched|bleached)?\s*(wheat )?flour|^white rice/.test(parts[0] || "")) { score -= 1; notes.push("refined grain first"); }
  if (/\borganic\b/.test(String(title).toLowerCase() + text) || (parts.length && parts.length <= 3)) score += 1;
  if (!text) score = Math.min(score, 6);
  score = Math.max(1, Math.min(10, score));
  const win_reason = !text
    ? "Ingredients could not be found, so this score is an estimate."
    : notes.length
      ? `Scores ${score}/10: ${notes.join(", ")}.`
      : parts.length <= 5
        ? `Short, simple ingredient list (${parts.length} ingredients).`
        : "No major processing or sugar concerns found.";
  return { health_score: score, win_reason };
}
