import { useState } from "react";
import ItemCard from "./ItemCard.jsx";
import { MealPhoto } from "./MealPicker.jsx";

export default function ResultsView({ run, catalog, selections, skipped, finding, onChoose, onQty, onSkip, onUnskip, onFind, onRestart, pantry = [], onClearPantry }) {
  const [filter, setFilter] = useState("all");
  if (!run) return null;

  const items = run.items || [];
  const finished = Object.keys(run.results || {}).length;
  const total = items.length;
  const categories = [...new Set(items.map((i) => i.category))];
  const needsLook = items.filter((it) => run.results[it.key] && !selections[it.key]?.card && !skipped[it.key]);
  const bySlug = new Map((catalog?.meals || []).map((m) => [m.slug, m]));
  const mealCards = (run.meals || []).map((m) => ({ ...m, meal: bySlug.get(m.slug) || { title: m.title } }));
  const visible = items.filter((i) => filter === "all" || (filter === "look" ? needsLook.includes(i) : i.category === filter));
  const done = run.done && total > 0;

  return (
    <>
      <section className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1 space-y-2.5">
            <p className="text-sm font-semibold uppercase tracking-[0.12em] text-leaf">
              Step 3 of 3 · {total === 0 ? "Reading your list" : run.done ? `Checked ${total} labels` : `Checking labels, ${finished} of ${total}`}
            </p>
            <h1 className="font-display text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-5xl">
              {done ? "Your clean cart is ready" : "Building your clean cart…"}
            </h1>
            <p className="max-w-xl text-[17px] leading-relaxed text-muted">
              {done ? "Each item is the cleanest match we found at your store for your health profile. Tap a backup to swap." : "We're finding each item at your store and reading every label."}
            </p>
            {!run.done && (
              <div className="h-2.5 max-w-md overflow-hidden rounded-full bg-sand">
                <div className="h-full rounded-full bg-leaf transition-all duration-500" style={{ width: `${total ? Math.max(6, (finished / total) * 100) : 6}%` }} />
              </div>
            )}
          </div>
          {mealCards.length > 0 && (
            <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 lg:mx-0 lg:px-0">
              {mealCards.slice(0, 4).map((m) => (
                <figure key={m.slug || m.title} className="w-32 shrink-0 space-y-1.5">
                  <MealPhoto meal={m.meal} compact className="h-24 w-32 rounded-2xl" />
                  <figcaption className="text-sm leading-tight font-semibold">{m.title}<span className="block font-normal text-muted">{m.servings} servings</span></figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-5 px-4 pt-6 pb-44 sm:px-8">
        {run.error && <p className="rounded-2xl bg-red-50 p-4 text-red-800">{run.error}</p>}
        {(run.parser === "fallback" || run.pantry?.length > 0 || mealCards.some((m) => m.credit)) && (
          <div className="space-y-1 text-sm text-muted">
            {run.parser === "fallback" && <p className="text-clay">Meal expansion is off (no ANTHROPIC_API_KEY), so each line was searched as written.</p>}
            {run.pantry?.length > 0 && <p>Assumed you already have: {run.pantry.join(", ")}.</p>}
            {mealCards.some((m) => m.credit) && <p>Recipe: <a className="underline" href="https://www.myplate.gov/myplate-kitchen" target="_blank" rel="noreferrer">USDA MyPlate Kitchen</a>.</p>}
          </div>
        )}

        {pantry.length > 0 && (
          <p className="text-sm text-muted">
            At home from last time: {pantry.join(", ")}.{" "}
            <button type="button" onClick={onClearPantry} className="min-h-9 font-semibold text-leaf underline-offset-4 hover:underline">Forget these</button>
          </p>
        )}

        {total > 0 && (
          <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter items">
            {[["all", `All ${total}`], ...categories.map((c) => [c, `${c} · ${items.filter((i) => i.category === c).length}`])].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
                className={`min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold capitalize ${filter === k ? "border-ink bg-ink text-white" : "border-line-strong bg-white"}`}>{l}</button>
            ))}
            {needsLook.length > 0 && (
              <button type="button" onClick={() => setFilter("look")} aria-pressed={filter === "look"}
                className={`min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold ${filter === "look" ? "border-clay bg-clay text-white" : "border-clay-line bg-clay-soft text-clay"}`}>
                Needs a look · {needsLook.length}
              </button>
            )}
          </div>
        )}

        {total === 0 && !run.error && (
          <div className="grid gap-5 md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-56 animate-pulse rounded-[22px] bg-white shadow-[0_0_0_1px_var(--color-line)]" />)}
          </div>
        )}

        <div className="grid items-start gap-5 md:grid-cols-2">
          {visible.map((item) => (
            <ItemCard key={item.key} item={item} result={run.results[item.key]} selection={selections[item.key]}
              skipped={skipped[item.key] || false} finding={Boolean(finding[item.key])}
              onChoose={(card) => onChoose(item.key, card)} onQty={(q) => onQty(item.key, q)}
              onSkip={() => onSkip(item.key)} onUnskip={() => onUnskip(item.key)} onFind={(q) => onFind(item.key, q)} />
          ))}
        </div>

        {run.done && (
          <div className="pt-2 text-center">
            <button type="button" onClick={onRestart} className="min-h-11 px-3 font-semibold text-leaf">Start a new list</button>
          </div>
        )}
      </main>
    </>
  );
}
