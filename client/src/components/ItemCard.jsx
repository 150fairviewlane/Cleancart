import { useState } from "react";
import { postJson } from "../api.js";

function ScoreBadge({ card }) {
  if (card.vetting_status === "whole_food") return <span className="rounded-full bg-lime-100 px-2 py-0.5 text-xs font-semibold text-lime-800">Whole food</span>;
  if (card.vetting_status === "unverified") return <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-semibold text-stone-700">Unverified label</span>;
  const s = card.personal_score ?? card.health_score;
  const color = s >= 8 ? "bg-emerald-600" : s >= 6 ? "bg-yellow-500" : "bg-orange-500";
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-bold text-white ${color}`} title={card.personal_score !== card.health_score ? `Base score ${card.health_score}, adjusted for your health profile` : "Health score"}>
      {s}/10
    </span>
  );
}

function HealthNotes({ notes }) {
  if (!notes?.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1">
      {notes.map((n, i) => (
        <li key={i} className={`rounded px-2 py-0.5 text-xs ${n.effect === "penalty" && n.reason.startsWith("Labeled") ? "bg-emerald-50 text-emerald-800" : n.effect === "penalty" ? "bg-orange-50 text-orange-800" : "bg-sky-50 text-sky-800"}`}
          title={n.condition}>
          {n.reason}
        </li>
      ))}
    </ul>
  );
}

function Pick({ card, qty, onQty, onRemove }) {
  const [refresh, setRefresh] = useState("");
  const [showIngr, setShowIngr] = useState(false);
  async function labelChanged() {
    try {
      const r = await postJson(`/api/products/${card.retailer}/${card.item_id}/refresh`, {});
      setRefresh(r.message);
    } catch (e) {
      setRefresh(e.message);
    }
  }
  return (
    <div className="flex gap-4">
      {card.thumbnail ? <img src={card.thumbnail} alt="" className="h-24 w-24 flex-none rounded-lg object-contain" loading="lazy" /> : <div className="h-24 w-24 flex-none rounded-lg bg-stone-100" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <ScoreBadge card={card} />
          {card.reformulated_note && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">Newly reformulated: {card.reformulated_note}</span>}
          {card.demo && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Demo</span>}
        </div>
        <h3 className="mt-1 font-semibold leading-snug">{card.title}</h3>
        <p className="text-sm text-stone-600">
          {card.price != null ? `$${card.price.toFixed(2)}` : "Price unavailable"}
          {card.price_per_unit && <span className="text-stone-400"> · {card.price_per_unit}</span>}
        </p>
        {card.win_reason && <p className="mt-1 text-sm text-stone-700"><span className="font-medium">Why it won:</span> {card.win_reason}</p>}
        {card.vetting_status === "unverified" && <p className="mt-1 text-sm text-stone-600">We couldn't find this label's ingredients. Check the package before you buy.</p>}
        <HealthNotes notes={card.health_notes} />
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1">Qty
            <input type="number" min={1} max={24} value={qty} onChange={(e) => onQty(Number(e.target.value) || 1)} className="w-14 rounded border border-stone-300 px-1 py-0.5" />
          </label>
          <a href={card.url} target="_blank" rel="noreferrer" className="text-emerald-700 underline">View at store</a>
          {card.ingredients_text && <button type="button" onClick={() => setShowIngr(!showIngr)} className="text-stone-600 underline">Ingredients</button>}
          {card.vetting_status !== "whole_food" && <button type="button" onClick={labelChanged} className="text-stone-600 underline">Label changed?</button>}
          <button type="button" onClick={onRemove} className="text-stone-400 underline">Remove</button>
        </div>
        {refresh && <p className="mt-1 text-xs text-stone-500">{refresh}</p>}
        {showIngr && <p className="mt-2 rounded bg-stone-50 p-2 text-xs text-stone-600">{card.ingredients_text}</p>}
      </div>
    </div>
  );
}

export default function ItemCard({ item, result, selection, onChoose, onQty, onRemove }) {
  const [showRejected, setShowRejected] = useState(false);
  const header = (
    <div className="mb-3 flex items-baseline justify-between gap-2">
      <p className="font-medium capitalize">{item.name} <span className="text-sm font-normal text-stone-400">{item.quantity_text}</span></p>
      {item.from_meals?.length > 0 && <p className="truncate text-xs text-stone-400">for {item.from_meals.join(", ")}</p>}
    </div>
  );

  if (!result) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-4">
        {header}
        <div className="flex animate-pulse gap-4"><div className="h-24 w-24 rounded-lg bg-stone-100" /><div className="flex-1 space-y-2"><div className="h-4 w-2/3 rounded bg-stone-100" /><div className="h-4 w-1/3 rounded bg-stone-100" /></div></div>
      </div>
    );
  }

  const options = [result.pick, ...result.backups].filter(Boolean);
  const current = selection?.card;
  const others = options.filter((o) => o.item_id !== current?.item_id);

  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      {header}
      {result.status === "error" && <p className="text-sm text-red-700">{result.error}</p>}
      {result.status === "no_results" && <p className="text-sm text-stone-600">Not found at this store.</p>}
      {result.status === "no_clean_match" && <p className="text-sm text-orange-800">No option at this store passed your filters.</p>}

      {current ? (
        <Pick card={current} qty={selection.qty ?? item.pack_count} onQty={onQty} onRemove={onRemove} />
      ) : options.length > 0 ? (
        <button type="button" className="text-sm text-emerald-700 underline" onClick={() => onChoose(options[0])}>Add back to cart</button>
      ) : null}

      {others.length > 0 && (
        <div className="mt-4 border-t border-stone-100 pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-400">Clean backups, tap to swap</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {others.map((o) => (
              <button key={o.item_id} type="button" onClick={() => onChoose(o)} className="flex items-center gap-3 rounded-lg border border-stone-200 p-2 text-left hover:border-emerald-500">
                {o.thumbnail && <img src={o.thumbnail} alt="" className="h-12 w-12 rounded object-contain" loading="lazy" />}
                <div className="min-w-0">
                  <p className="truncate text-sm">{o.title}</p>
                  <p className="text-xs text-stone-500">
                    {o.price != null ? `$${o.price.toFixed(2)}` : ""}{" "}
                    {o.vetting_status === "unverified" ? "· unverified" : o.personal_score != null ? `· ${o.personal_score}/10` : ""}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {result.rejected?.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowRejected(!showRejected)} className="text-xs text-stone-500 underline">
            {showRejected ? "Hide" : "Show"} {result.rejected.length} filtered out
          </button>
          {showRejected && (
            <ul className="mt-2 space-y-1 text-xs text-stone-600">
              {result.rejected.map((r, i) => (
                <li key={i}><a href={r.url} target="_blank" rel="noreferrer" className="underline">{r.title}</a>: {r.reasons.join("; ")}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
