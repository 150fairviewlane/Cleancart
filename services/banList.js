// Additive synonym map. Each category is one toggle in the UI. Patterns run on
// normalized ingredient text (see normalizeIngredients), so "FD&C Red No. 40",
// "Red #40" and "red 40 lake" all become "red 40".

export const BAN_CATEGORIES = [
  {
    key: "hfcs",
    label: "High-fructose corn syrup",
    description: "HFCS, glucose-fructose syrup, isoglucose",
    additives: {
      "high-fructose corn syrup": [/high[\s-]*fructose\s+corn\s+syrup/, /\bhfcs\b/, /corn\s+syrup[,\s]+high[\s-]*fructose/],
      "glucose-fructose syrup": [/glucose[\s-]+fructose\s+syrup/, /fructose[\s-]+glucose\s+syrup/, /\bisoglucose\b/],
    },
  },
  {
    key: "corn_syrup",
    label: "Corn syrup",
    description: "Plain corn syrup and corn syrup solids (stricter than HFCS alone)",
    additives: {
      "corn syrup": [/(?<!fructose\s)(?<!high[\s-])\bcorn\s+syrup\b(?!\s*,?\s*high)/],
    },
  },
  {
    key: "artificial_dyes",
    label: "Artificial dyes",
    description: "Red 40, Red 3, Yellow 5 and 6, Blue 1 and 2, Green 3, and their lakes",
    additives: {
      "Red 40 (Allura Red)": [/\bred\s*40\b/, /\ballura\s+red\b/, /\be\s?129\b/],
      "Red 3 (Erythrosine)": [/\bred\s*3\b/, /\berythrosine?\b/, /\be\s?127\b/],
      "Yellow 5 (Tartrazine)": [/\byellow\s*5\b/, /\btartrazine\b/, /\be\s?102\b/],
      "Yellow 6 (Sunset Yellow)": [/\byellow\s*6\b/, /\bsunset\s+yellow\b/, /\be\s?110\b/],
      "Blue 1 (Brilliant Blue)": [/\bblue\s*1\b/, /\bbrilliant\s+blue\b/, /\be\s?133\b/],
      "Blue 2 (Indigo Carmine)": [/\bblue\s*2\b/, /\bindigo\s*carmine\b/, /\bindigotine?\b/, /\be\s?132\b/],
      "Green 3 (Fast Green)": [/\bgreen\s*3\b/, /\bfast\s+green\b/, /\be\s?143\b/],
      "Citrus Red 2": [/\bcitrus\s+red\s*2\b/],
      "Orange B": [/\borange\s+b\b/],
      "artificial color": [/\bartificial(ly)?\s+colou?r(s|ed|ing)?\b/],
    },
  },
  {
    key: "artificial_sweeteners",
    label: "Artificial sweeteners",
    description: "Sucralose, aspartame, acesulfame K, saccharin, neotame, advantame, cyclamate",
    additives: {
      sucralose: [/\bsucralose\b/, /\be\s?955\b/],
      aspartame: [/\baspartame\b/, /\be\s?951\b/],
      "acesulfame potassium": [/\bacesulfame\b/, /\bace[\s-]?k\b/, /\be\s?950\b/],
      saccharin: [/\bsaccharin\b/, /\be\s?954\b/],
      neotame: [/\bneotame\b/, /\be\s?961\b/],
      advantame: [/\badvantame\b/, /\be\s?969\b/],
      cyclamate: [/\bcyclamate\b/, /\be\s?952\b/],
    },
  },
  {
    key: "synthetic_preservatives",
    label: "Synthetic preservatives",
    description: "BHA, BHT, TBHQ, sodium benzoate, nitrites",
    additives: {
      BHA: [/\bbha\b/, /butylated\s+hydroxyanisole/],
      BHT: [/\bbht\b/, /butylated\s+hydroxytoluene/],
      TBHQ: [/\btbhq\b/, /tert[\s-]*butylhydroquinone/],
      "sodium benzoate": [/\bsodium\s+benzoate\b/, /\be\s?211\b/],
      nitrites: [/\bsodium\s+nitrite\b/, /\bpotassium\s+nitrite\b/, /\be\s?250\b/],
    },
  },
  {
    key: "hydrogenated_oils",
    label: "Hydrogenated oils",
    description: "Partially or fully hydrogenated oils",
    additives: {
      "hydrogenated oil": [/\b(partially\s+)?hydrogenated\b/],
    },
  },
  {
    key: "other_flagged",
    label: "Other flagged additives",
    description: "Titanium dioxide, potassium bromate, brominated vegetable oil",
    additives: {
      "titanium dioxide": [/\btitanium\s+dioxide\b/, /\be\s?171\b/],
      "potassium bromate": [/\bpotassium\s+bromate\b/, /\bbromated\s+flour\b/],
      "brominated vegetable oil": [/\bbrominated\s+vegetable\s+oil\b/, /\bbvo\b/],
    },
  },
];

// Matches the user's original intent: HFCS, corn syrup, dyes and sweeteners.
export const DEFAULT_BANS = ["hfcs", "corn_syrup", "artificial_dyes", "artificial_sweeteners"];
const VALID_KEYS = new Set(BAN_CATEGORIES.map((c) => c.key));

export function normalizeIngredients(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/f\s*d\s*&\s*c|fd\s*and\s*c/g, " ")
    .replace(/\bno\.\s*/g, "")
    .replace(/#\s*/g, "")
    .replace(/\b(\w+\s*\d+)\s+(aluminum\s+)?lake\b/g, "$1")
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Finds every additive from every category. Results are cached per product. */
export function detectAdditives(ingredientsText) {
  const text = normalizeIngredients(ingredientsText);
  if (!text) return [];
  const found = [];
  for (const cat of BAN_CATEGORIES) {
    for (const [name, patterns] of Object.entries(cat.additives)) {
      if (patterns.some((re) => re.test(text))) found.push(`${cat.key}:${name}`);
    }
  }
  return found;
}

export function sanitizeBans(bans) {
  if (!Array.isArray(bans)) return [...DEFAULT_BANS];
  return bans.filter((b) => VALID_KEYS.has(b));
}

/** Additives in this product that the user's ban list rejects. */
export function banReasons(detectedAdditives, bans) {
  const active = new Set(bans);
  return (detectedAdditives || []).filter((d) => active.has(d.split(":")[0])).map((d) => d.split(":").slice(1).join(":"));
}
