import ItemCard from "./ItemCard.jsx";

export default function ResultsView({ run, selections, skipped, finding, onChoose, onQty, onSkip, onUnskip, onFind }) {
  if (!run) {
    return (
      <section className="flex min-h-[300px] items-center justify-center rounded-2xl border-2 border-dashed border-stone-200 p-10 text-center text-stone-500">
        <div>
          <p className="text-lg font-medium">Pick your meals or type your grocery items.</p>
          <p className="mt-1 text-sm">We'll find each one at your store, check the label, and pick the cleanest option.</p>
        </div>
      </section>
    );
  }
  if (run.error && !run.items?.length) return <p className="rounded-xl bg-red-50 p-4 text-red-800">{run.error}</p>;

  const finished = Object.keys(run.results).length;
  const total = run.items.length;
  const categories = [...new Set(run.items.map((i) => i.category))];

  return (
    <section className="space-y-6">
      <div className="rounded-xl bg-white p-4 shadow-sm">
        {total === 0 ? (
          <p className="text-sm text-stone-600">Reading your list…</p>
        ) : (
          <>
            <div className="flex justify-between text-sm">
              <span>{run.done ? `Checked ${total} items` : `Checking labels… ${finished} of ${total}`}</span>
              {run.done && run.elapsed != null && <span className="text-stone-400">{(run.elapsed / 1000).toFixed(1)}s</span>}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100">
              <div className="h-full bg-emerald-600 transition-all" style={{ width: `${total ? (finished / total) * 100 : 0}%` }} />
            </div>
            {run.meals?.length > 0 && (
              <p className="mt-2 text-xs text-stone-500">
                Meals: {run.meals.map((m) => `${m.title} (${m.servings} servings)`).join(", ")}.
                {run.meals.some((m) => m.credit) && <> Recipe: <a className="underline" href="https://www.myplate.gov/myplate-kitchen" target="_blank" rel="noreferrer">USDA MyPlate Kitchen</a>.</>}
              </p>
            )}
            {run.parser === "fallback" && (
              <p className="mt-2 text-xs text-amber-700">Meal expansion is off (no ANTHROPIC_API_KEY), so each line was searched as written.</p>
            )}
            {run.pantry?.length > 0 && (
              <p className="mt-2 text-xs text-stone-500">Assumed you already have: {run.pantry.join(", ")}.</p>
            )}
          </>
        )}
        {run.error && <p className="mt-2 text-sm text-red-700">{run.error}</p>}
      </div>

      {categories.map((cat) => (
        <div key={cat}>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-stone-500">{cat}</h2>
          <div className="space-y-3">
            {run.items.filter((i) => i.category === cat).map((item) => (
              <ItemCard key={item.key} item={item} result={run.results[item.key]} selection={selections[item.key]}
                skipped={Boolean(skipped[item.key])} finding={Boolean(finding[item.key])}
                onChoose={(card) => onChoose(item.key, card)} onQty={(q) => onQty(item.key, q)}
                onSkip={() => onSkip(item.key)} onUnskip={() => onUnskip(item.key)} onFind={(q) => onFind(item.key, q)} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
