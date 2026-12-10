import { useEffect, useMemo, useState } from "react";

const MYPLATE_URL = "https://www.myplate.gov/myplate-kitchen";

export function Stepper({ value, onChange, min = 1, max = 24, label = "servings" }) {
  return (
    <div className="inline-flex items-center rounded-lg border border-stone-300 bg-white text-sm" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label={`Fewer ${label}`} className="px-2 py-1 text-stone-600 disabled:opacity-30"
        disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <span className="min-w-[4.5rem] text-center tabular-nums">{value} {label}</span>
      <button type="button" aria-label={`More ${label}`} className="px-2 py-1 text-stone-600 disabled:opacity-30"
        disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
    </div>
  );
}

export function MealPhoto({ meal, category, className = "", compact = false }) {
  const [broken, setBroken] = useState(false);
  if (meal.image_url && !broken) {
    return <img src={meal.image_url} alt={meal.title} loading="lazy" onError={() => setBroken(true)} className={`object-cover ${className}`} />;
  }
  return (
    <div className={`flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 to-amber-50 text-stone-400 ${className}`}>
      <span className={compact ? "text-xl" : "text-4xl"} aria-hidden>{category?.emoji || "🍽️"}</span>
      {!compact && <span className="mt-1 text-[10px] uppercase tracking-wide">Photo coming soon</span>}
    </div>
  );
}

function MealCard({ meal, category, fit, selected, servings, onToggle, onServings }) {
  const blocked = fit?.conflicts?.length > 0;
  return (
    <div role="button" tabIndex={0} onClick={onToggle} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onToggle())}
      aria-pressed={selected}
      className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-white text-left shadow-sm transition hover:shadow-md focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
        selected ? "border-emerald-600 ring-2 ring-emerald-600" : "border-stone-200"}`}>
      <div className="relative aspect-[4/3] w-full">
        <MealPhoto meal={meal} category={category} className="h-full w-full" />
        {selected && <span className="absolute right-2 top-2 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">✓ Added</span>}
        {meal.origin === "myplate" && (
          <span className="absolute bottom-1 left-1 rounded bg-white/85 px-1.5 py-0.5 text-[10px] text-stone-600">USDA MyPlate Kitchen</span>
        )}
        {meal.origin === "house" && meal.image_url && meal.image_credit && (
          <a href={meal.image_source_url || "https://www.pexels.com"} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
            className="absolute bottom-1 right-1 max-w-[85%] truncate rounded bg-black/35 px-1.5 py-0.5 text-[9px] text-white/90 hover:bg-black/55">
            {meal.image_credit.replace(/^Photo: /, "📷 ")}
          </a>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-2">
        <p className="text-sm font-semibold leading-tight">{meal.title}</p>
        {fit && (fit.good.length > 0 || fit.warn.length > 0 || blocked) && (
          <div className="flex flex-wrap gap-1">
            {fit.conflicts.map((c) => <span key={c} className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] text-red-800">{c}</span>)}
            {fit.good.map((g) => <span key={g} className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-800">✓ {g}</span>)}
            {fit.warn.slice(0, 2).map((w) => <span key={w} className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">{w}</span>)}
          </div>
        )}
        {selected && <div className="mt-auto pt-1"><Stepper value={servings} onChange={onServings} /></div>}
      </div>
    </div>
  );
}

/** Full-screen photo grid. picks = [{slug, servings}] */
export default function MealPicker({ catalog, fit, picks, setPicks, onClose }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [fitsOnly, setFitsOnly] = useState(false);
  const cats = useMemo(() => new Map((catalog?.categories || []).map((c) => [c.key, c])), [catalog]);
  const pickMap = useMemo(() => new Map(picks.map((p) => [p.slug, p])), [picks]);
  const hasProfile = fit && Object.values(fit).some((f) => f.good.length || f.conflicts.length || f.warn.length);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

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

  const toggle = (slug) => setPicks((p) => (p.some((x) => x.slug === slug) ? p.filter((x) => x.slug !== slug) : [...p, { slug, servings: 4 }]));
  const setServings = (slug, servings) => setPicks((p) => p.map((x) => (x.slug === slug ? { ...x, servings } : x)));

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-stone-50" role="dialog" aria-modal="true" aria-label="Pick meals">
      <div className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl space-y-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-emerald-800">Pick your meals</h2>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search meals or ingredients"
              className="min-w-0 flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm" autoFocus />
            <button type="button" onClick={onClose} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">
              Done{picks.length ? ` (${picks.length})` : ""}
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {[{ key: "all", label: "All", emoji: "" }, ...(catalog?.categories || []).filter((c) => counts[c.key])].map((c) => (
              <button key={c.key} type="button" onClick={() => setCat(c.key)}
                className={`shrink-0 rounded-full border px-3 py-1 text-sm ${cat === c.key ? "border-emerald-700 bg-emerald-700 text-white" : "border-stone-300 bg-white text-stone-700"}`}>
                {c.emoji ? `${c.emoji} ` : ""}{c.label}{c.key !== "all" ? ` · ${counts[c.key]}` : ""}
              </button>
            ))}
          </div>
          {hasProfile && (
            <label className="flex items-center gap-2 text-sm text-stone-600">
              <input type="checkbox" className="accent-emerald-700" checked={fitsOnly} onChange={(e) => setFitsOnly(e.target.checked)} />
              Hide meals that conflict with my allergies or diet
            </label>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-4">
          {!catalog && <p className="text-sm text-stone-500">Loading meals…</p>}
          {catalog && shown.length === 0 && (
            <p className="rounded-xl bg-white p-6 text-center text-sm text-stone-500">
              No meals match. You can still type any meal in the box under "Other meals or items".
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {shown.map((m) => (
              <MealCard key={m.slug} meal={m} category={cats.get(m.category)} fit={fit?.[m.slug]}
                selected={pickMap.has(m.slug)} servings={pickMap.get(m.slug)?.servings || 4}
                onToggle={() => toggle(m.slug)} onServings={(s) => setServings(m.slug, s)} />
            ))}
          </div>
          {meals.some((m) => m.origin === "myplate") && (
            <p className="mt-6 text-center text-xs text-stone-500">
              Recipes marked USDA MyPlate Kitchen: Recipe: <a href={MYPLATE_URL} target="_blank" rel="noreferrer" className="underline">USDA MyPlate Kitchen</a>.
              Health tags are general guidance, not medical advice.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
