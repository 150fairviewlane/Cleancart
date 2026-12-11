import { useMemo, useState } from "react";
import { Icon, Stepper } from "./ui.jsx";
import { sharedIngredients } from "../../../shared/savings.js";

const MYPLATE_URL = "https://www.myplate.gov/myplate-kitchen";

export function MealPhoto({ meal, category, className = "", compact = false }) {
  const [broken, setBroken] = useState(false);
  if (meal.image_url && !broken) {
    return <img src={meal.image_url} alt={meal.title} loading="lazy" onError={() => setBroken(true)} className={`object-cover ${className}`} />;
  }
  return (
    <div className={`flex flex-col items-center justify-center bg-gradient-to-br from-leaf-soft to-clay-soft text-muted ${className}`}>
      <span className={compact ? "text-xl" : "text-5xl"} aria-hidden>{category?.emoji || "🍽️"}</span>
      {!compact && <span className="mt-2 text-[11px] font-semibold uppercase tracking-wider">Photo coming soon</span>}
    </div>
  );
}

function MealCard({ meal, category, fit, selected, servings, shared = 0, onToggle, onServings }) {
  const blocked = fit?.conflicts?.length > 0;
  return (
    <div className={`group relative flex flex-col overflow-hidden rounded-[20px] bg-white transition ${
      selected ? "shadow-[0_0_0_3px_var(--color-leaf),0_8px_20px_rgba(47,107,74,0.18)]" : "shadow-[0_0_0_1px_var(--color-line)] hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_var(--color-line),0_10px_24px_rgba(28,43,34,0.12)]"}`}>
      <div className="relative">
      <button type="button" onClick={onToggle} aria-pressed={selected} aria-label={`${selected ? "Remove" : "Add"} ${meal.title}`}
        className="relative block aspect-[4/3] w-full overflow-hidden text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-leaf/40">
        <MealPhoto meal={meal} category={category} className={`h-full w-full transition duration-300 group-hover:scale-[1.03] ${blocked && !selected ? "opacity-70 grayscale-[40%]" : ""}`} />
        <span className={`absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold shadow-sm ${
          selected ? "bg-leaf text-white" : "bg-white/95 text-ink"}`}>
          <Icon name={selected ? "check" : "plus"} className="h-4 w-4" strokeWidth={3} />{selected ? "Added" : "Add"}
        </span>
        {meal.origin === "myplate" && (
          <span className="absolute bottom-2 left-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] text-muted">USDA MyPlate Kitchen</span>
        )}
      </button>
      {meal.image_url && meal.image_credit && meal.image_source_url && (
        <a href={meal.image_source_url} target="_blank" rel="noreferrer"
          className="absolute bottom-2 right-2 max-w-[70%] truncate rounded-md bg-black/35 px-1.5 py-0.5 text-[10px] text-white/90 hover:bg-black/55">
          {meal.image_credit.replace(/^Photo: /, "📷 ")}
        </a>
      )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3.5 sm:p-4">
        <button type="button" onClick={onToggle} className="text-left font-display text-lg leading-tight font-semibold sm:text-xl">{meal.title}</button>
        {fit && (fit.good.length > 0 || fit.warn.length > 0 || blocked) && (
          <div className="flex flex-wrap gap-1.5">
            {fit.conflicts.map((c) => <span key={c} className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800">{c}</span>)}
            {fit.good.map((g) => <span key={g} className="rounded-full bg-leaf-soft px-2.5 py-1 text-xs font-semibold text-leaf-dark">{g}</span>)}
            {fit.warn.slice(0, 2).map((w) => <span key={w} className="rounded-full bg-clay-soft px-2.5 py-1 text-xs font-semibold text-clay">{w}</span>)}
          </div>
        )}
        {!selected && shared >= 2 && (
          <p className="text-[13px] font-semibold text-leaf" title="Buying for meals that share ingredients means less waste and fewer extra items">
            Shares {shared} ingredients with your picks
          </p>
        )}
        {selected && <div className="mt-auto pt-1"><Stepper value={servings} onChange={onServings} size="sm" /></div>}
      </div>
    </div>
  );
}

/** Search, category chips and the big photo grid. picks = [{slug, servings}] */
export default function MealGrid({ catalog, fit, picks, setPicks, q }) {
  const [cat, setCat] = useState("all");
  const [fitsOnly, setFitsOnly] = useState(false);
  const cats = useMemo(() => new Map((catalog?.categories || []).map((c) => [c.key, c])), [catalog]);
  const pickMap = useMemo(() => new Map(picks.map((p) => [p.slug, p])), [picks]);
  const hasProfile = fit && Object.values(fit).some((f) => f.good.length || f.conflicts.length || f.warn.length);
  const meals = catalog?.meals || [];

  const counts = useMemo(() => {
    const c = {};
    for (const m of meals) c[m.category] = (c[m.category] || 0) + 1;
    return c;
  }, [meals]);

  const shown = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    return meals.filter((m) => {
      if (cat !== "all" && m.category !== cat) return false;
      if (fitsOnly && fit?.[m.slug]?.conflicts?.length) return false;
      if (!terms.length) return true;
      const hay = `${m.title} ${(m.ingredient_names || []).join(" ")} ${cats.get(m.category)?.label || ""}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [meals, q, cat, fitsOnly, fit, cats]);

  // Meals that reuse what's already on the list cost less and waste less.
  const pickedMeals = useMemo(() => meals.filter((m) => pickMap.has(m.slug)), [meals, pickMap]);

  const toggle = (slug) => setPicks((p) => (p.some((x) => x.slug === slug) ? p.filter((x) => x.slug !== slug) : [...p, { slug, servings: 4 }]));
  const setServings = (slug, servings) => setPicks((p) => p.map((x) => (x.slug === slug ? { ...x, servings } : x)));

  const chips = [{ key: "all", label: "All meals" }, ...(catalog?.categories || []).filter((c) => counts[c.key])];
  return (
    <div className="space-y-5">
      <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label="Meal categories">
        {chips.map((c) => (
          <button key={c.key} type="button" onClick={() => setCat(c.key)} aria-pressed={cat === c.key}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold transition ${
              cat === c.key ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink hover:border-ink/40"}`}>
            {c.label}{c.key !== "all" && <span className={cat === c.key ? "text-white/60" : "text-muted"}> {counts[c.key]}</span>}
          </button>
        ))}
      </div>
      {hasProfile && (
        <label className="flex min-h-11 items-center gap-3 text-[15px] text-muted">
          <input type="checkbox" className="h-5 w-5 accent-leaf" checked={fitsOnly} onChange={(e) => setFitsOnly(e.target.checked)} />
          Hide meals that conflict with my allergies or diet
        </label>
      )}

      {!catalog && <p className="text-muted">Loading meals…</p>}
      {catalog && shown.length === 0 && (
        <p className="rounded-3xl bg-white p-8 text-center text-muted shadow-[0_0_0_1px_var(--color-line)]">
          No meals match. You can type any meal or grocery item in the box below.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
        {shown.map((m) => (
          <MealCard key={m.slug} meal={m} category={cats.get(m.category)} fit={fit?.[m.slug]}
            selected={pickMap.has(m.slug)} shared={pickedMeals.length ? sharedIngredients(m, pickedMeals) : 0} servings={pickMap.get(m.slug)?.servings || 4}
            onToggle={() => toggle(m.slug)} onServings={(s) => setServings(m.slug, s)} />
        ))}
      </div>
      {meals.some((m) => m.origin === "myplate") && (
        <p className="text-center text-xs text-muted">
          Recipes marked USDA MyPlate Kitchen: Recipe: <a href={MYPLATE_URL} target="_blank" rel="noreferrer" className="underline">USDA MyPlate Kitchen</a>.
          Health tags are general guidance, not medical advice.
        </p>
      )}
    </div>
  );
}
