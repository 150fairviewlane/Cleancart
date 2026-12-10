// Pure parsing for MyPlate Kitchen pages. No network here, so it can be unit tested.
// The page layout isn't documented, so every field has a DOM strategy and a
// plain-text fallback, and the importer reports anything it couldn't read.
import * as cheerio from "cheerio";

// ---------- federal-source filter ----------
// MyPlate Kitchen lists each recipe's "Source:". USDA and other federal content is
// public domain; partner recipes (universities, extension services, states,
// counties, SNAP-Ed programs) and their photos may be copyrighted.
// A recipe is imported only if its source names a federal agency AND names no
// non-federal partner. When in doubt, it is skipped and listed in the report.
const FEDERAL = [
  /\bUSDA\b/,
  /\bU\.?\s?S\.? Department of Agriculture\b/i,
  /\bFood and Nutrition Service\b/i,
  /\bCenter for Nutrition Policy and Promotion\b/i,
  /\bCNPP\b/,
  /\bTeam Nutrition\b/i,
  /\bWhat'?s Cooking\?? USDA Mixing Bowl\b/i,
  /\bSNAP-Ed Connection\b/i,
  /\bFood Distribution Program on Indian Reservations\b/i,
  /\bFDPIR\b/,
  /\bCommodity Supplemental Food Program\b/i,
  /\bUSDA Foods\b/i,
  /\bNational Heart,? Lung,? and Blood Institute\b/i,
  /\bNHLBI\b/,
  /\bNational Institutes? of Health\b/i,
  /\bNational Cancer Institute\b/i,
  /\bCenters for Disease Control\b/i,
  /\bFood and Drug Administration\b/i,
  /\bU\.?S\.? Department of Health and Human Services\b/i,
  /\bIndian Health Service\b/i,
  /\bDepartment of Veterans Affairs\b/i,
];
const NON_FEDERAL = /\b(universit(y|ies)|college|extension|cooperative|county|counties|state of|commonwealth|city of|parish|tribe of|foundation|association|council|inc\.?|llc|school district|hospital|clinic|cookbook|magazine|\.com|\.org|\.edu)\b|\b(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/i;

/** @returns {{federal: boolean, reason: string}} */
export function classifySource(sourceText) {
  const s = String(sourceText || "").trim();
  if (!s) return { federal: false, reason: "no source listed" };
  const fed = FEDERAL.find((re) => re.test(s));
  if (!fed) return { federal: false, reason: "source is not a federal agency" };
  const partner = s.match(NON_FEDERAL);
  if (partner) return { federal: false, reason: `source also names a non-federal partner ("${partner[0]}")` };
  return { federal: true, reason: "federal source" };
}

// ---------- page text helpers ----------

const BLOCK_TAGS = /<\/(p|div|li|h[1-6]|tr|td|th|dt|dd|section|article|header|footer|ul|ol|table|label|figcaption|span|strong|b|a)>|<br\s*\/?>/gi;

/** Visible text as trimmed, non-empty lines. */
export function pageLines(html) {
  const $ = cheerio.load(String(html).replace(BLOCK_TAGS, (m) => `${m}\n`));
  $("script, style, noscript, svg, nav, header, footer, .usa-banner, .usa-footer").remove();
  return $("body").text().split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const SECTION_END = /^(ingredients|directions|instructions|preparation|notes|nutrition information|nutrition facts|myplate food groups|total calories|source:?|print|share|makes:?|cook time|prep time|recipe tags|related recipes|reviews?|tips?)$/i;

function linesAfter(lines, labelRe, { max = 60 } = {}) {
  const i = lines.findIndex((l) => labelRe.test(l));
  if (i < 0) return [];
  const out = [];
  const inline = lines[i].replace(labelRe, "").replace(/^[:\s]+/, "").trim();
  if (inline) out.push(inline);
  for (let j = i + 1; j < lines.length && out.length < max; j++) {
    if (SECTION_END.test(lines[j].replace(/:$/, ":")) || SECTION_END.test(lines[j].replace(/:$/, ""))) break;
    out.push(lines[j]);
  }
  return out;
}

// ---------- recipe page ----------

const NUTRIENTS = [
  ["calories", /^Total Calories\b/i, ""],
  ["fat_g", /^Total Fat\b/i, "g"],
  ["saturated_fat_g", /^Saturated Fat\b/i, "g"],
  ["trans_fat_g", /^Trans Fat\b/i, "g"],
  ["cholesterol_mg", /^Cholesterol\b/i, "mg"],
  ["sodium_mg", /^Sodium\b/i, "mg"],
  ["carbs_g", /^(Total )?Carbohydrates?\b/i, "g"],
  ["fiber_g", /^Dietary Fiber\b/i, "g"],
  ["sugars_g", /^Total Sugars\b/i, "g"],
  ["added_sugars_g", /^(Includes )?Added Sugars\b/i, "g"],
  ["protein_g", /^Protein\b/i, "g"],
  ["potassium_mg", /^Potassium\b/i, "mg"],
];

function parseNutrition(lines) {
  const out = {};
  for (const [key, re] of NUTRIENTS) {
    const i = lines.findIndex((l) => re.test(l));
    if (i < 0) continue;
    // value on the same line ("Sodium 250 mg") or the next line ("250 mg")
    const candidates = [lines[i].replace(re, ""), lines[i + 1] || ""];
    for (const c of candidates) {
      const m = c.match(/^\s*:?\s*(\d+(?:\.\d+)?)\s*(mg|g|mcg|kcal)?\b/i);
      if (m) {
        let v = Number(m[1]);
        if (key.endsWith("_mg") && m[2]?.toLowerCase() === "g") v *= 1000;
        out[key] = v;
        break;
      }
      if (/^\s*N\/?A\b/i.test(c)) break;
    }
  }
  return Object.keys(out).length ? out : null;
}

function absolute(url, base) {
  try { return new URL(url, base).href; } catch { return null; }
}

function listItemsNear($, labelRe) {
  let found = [];
  $("h1,h2,h3,h4,h5,h6,strong,b,div,span,p,dt").each((_, el) => {
    if (found.length) return;
    const own = $(el).clone().children().remove().end().text().replace(/\s+/g, " ").trim();
    if (!labelRe.test(own)) return;
    let node = $(el);
    for (let depth = 0; depth < 4 && !found.length; depth++) {
      const li = node.nextAll().find("li").addBack().filter("li");
      const lists = node.nextAll("ul,ol").first().find("li");
      const pick = lists.length ? lists : li.length ? li : node.nextAll().find("li");
      if (pick.length) found = pick.map((_, x) => $(x).text().replace(/\s+/g, " ").trim()).get().filter(Boolean);
      node = node.parent();
    }
  });
  return found;
}

/**
 * Parses a MyPlate Kitchen recipe page.
 * @returns {{title, image_url, image_alt, description, ingredients: string[], directions: string[], servings, serving_size_g, nutrition, source_name}}
 */
export function parseRecipePage(html, pageUrl) {
  const $ = cheerio.load(html);
  const lines = pageLines(html);

  const title = ($("h1").first().text() || $('meta[property="og:title"]').attr("content") || $("title").text().split("|")[0])
    .replace(/\s+/g, " ").trim();

  const ogImage = $('meta[property="og:image"]').attr("content");
  const img = $("main img, article img, .recipe img, img").filter((_, el) => /recipe|dish|food/i.test($(el).attr("alt") || "") ||
    /recipe/i.test($(el).attr("src") || "")).first();
  const imgSrc = ogImage || img.attr("src") || img.attr("data-src");
  const image_url = imgSrc ? absolute(imgSrc, pageUrl) : null;
  const image_alt = img.attr("alt") || null;

  let ingredients = listItemsNear($, /^ingredients:?$/i);
  if (!ingredients.length) ingredients = linesAfter(lines, /^ingredients:?$/i);
  let directions = listItemsNear($, /^(directions|instructions|preparation):?$/i);
  if (!directions.length) directions = linesAfter(lines, /^(directions|instructions|preparation):?$/i);

  const text = lines.join("\n");
  const makes = text.match(/Makes:?\s*(\d+)\s*(servings?|portions?|people)/i) || text.match(/(?:Serves|Servings):?\s*(\d+)/i);
  const servings = makes ? Number(makes[1]) : null;
  const ss = text.match(/Serving Size:?[^\n(]*\((\d+(?:\.\d+)?)\s*g\)/i);
  const serving_size_g = ss ? Math.round(Number(ss[1])) : null;

  const source_name = linesAfter(lines, /^Source:?/i, { max: 6 }).join(", ").replace(/\s*,\s*,/g, ",").trim() || null;
  const description = $('meta[name="description"]').attr("content") || $('meta[property="og:description"]').attr("content") || null;

  return {
    title, image_url, image_alt, description: description?.trim() || null,
    ingredients, directions, servings, serving_size_g, nutrition: parseNutrition(lines), source_name,
  };
}

/** Recipe page links on a listing page or sitemap. */
export function extractRecipeLinks(htmlOrXml, base, sameSiteHosts = new Set()) {
  const out = new Set();
  const re = /(?:href=["']|<loc>)\s*([^"'<\s]*\/recipes\/[a-z0-9][a-z0-9-]*)\/?(?:["'<?#])/gi;
  let m;
  while ((m = re.exec(htmlOrXml))) {
    const url = absolute(m[1].replace(/&amp;/g, "&"), base);
    if (url && (new URL(url).host === new URL(base).host || sameSiteHosts.has(new URL(url).host))) out.add(url.replace(/\/$/, ""));
  }
  return [...out];
}

// ---------- robots.txt ----------

/** Minimal robots.txt reader for the '*' group (and our own agent name). */
export function parseRobots(txt, agent = "cleancart") {
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  for (const rawLine of String(txt).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, "").trim();
    if (!line) continue;
    const [k, ...rest] = line.split(":");
    const key = k.trim().toLowerCase();
    const val = rest.join(":").trim();
    if (key === "user-agent") {
      if (!lastWasAgent) { cur = { agents: [], disallow: [], allow: [], delay: null }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === "disallow" && val) cur.disallow.push(val);
    if (key === "allow" && val) cur.allow.push(val);
    if (key === "crawl-delay") cur.delay = Number(val) || null;
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== "*" && agent.toLowerCase().includes(a)));
  const star = groups.find((g) => g.agents.includes("*"));
  const g = mine || star || { disallow: [], allow: [], delay: null };
  const toRe = (p) => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
  const rules = [...g.allow.map((p) => ({ allow: true, p, re: toRe(p) })), ...g.disallow.map((p) => ({ allow: false, p, re: toRe(p) }))];
  return {
    crawlDelaySec: g.delay,
    isAllowed(pathAndQuery) {
      // longest matching rule wins; ties go to allow
      let best = null;
      for (const r of rules) if (r.re.test(pathAndQuery) && (!best || r.p.length > best.p.length || (r.p.length === best.p.length && r.allow))) best = r;
      return !best || best.allow;
    },
  };
}
