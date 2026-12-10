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

function Pick({ card, qty, onQty }) {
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
        </div>
        {refresh && <p className="mt-1 text-xs text-stone-500">{refresh}</p>}
        {showIngr && <p className="mt-2 rounded bg-stone-50 p-2 text-xs text-stone-600">{card.ingredients_text}</p>}
      </div>
    </div>
  );
}

function OptionButton({ card, onChoose, label }) {
  return (
    <button type="button" onClick={() => onChoose(card)} className="flex items-center gap-3 rounded-lg border border-stone-200 p-2 text-left hover:border-emerald-500">
      {card.thumbnail && <img src={card.thumbnail} alt="" className="h-12 w-12 rounded object-contain" loading="lazy" />}
      <div className="min-w-0">
        <p className="truncate text-sm">{card.title}</p>
        <p className="text-xs text-stone-500">
          {card.price != null ? `$${card.price.toFixed(2)}` : ""}{" "}
          {card.vetting_status === "unverified" ? "· unverified" : card.personal_score != null ? `· ${card.personal_score}/10` : ""}
        </p>
        {card.compromise && <p className="text-xs text-orange-700">{card.compromise}</p>}
        {label && <p className="text-xs font-medium text-emerald-700">{label}</p>}
      </div>
    </button>
  );
}

function FindAnother({ result, item, finding, onFind }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(result?.search_query || item.search_query || item.name);
  if (!open) {
    return (
      <>
        <button type="button" disabled={finding} onClick={() => onFind()} className="rounded-lg border border-emerald-700 px-3 py-1 text-sm font-medium text-emerald-800 disabled:opacity-50">
          {finding ? "Searching…" : "Find another"}
        </button>
        <button type="button" disabled={finding} onClick={() => setOpen(true)} className="text-sm text-emerald-700 underline disabled:opacity-50">
          Search different words
        </button>
      </>
    );
  }
  return (
    <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); onFind(q); setOpen(false); }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2 py-1 text-sm" aria-label="Search for" />
      <button type="submit" disabled={finding || !q.trim()} className="rounded-lg bg-emerald-700 px-3 py-1 text-sm font-medium text-white disabled:opacity-50">Search</button>
      <button type="button" onClick={() => setOpen(false)} className="text-sm text-stone-500 underline">Cancel</button>
    </form>
  );
}

export default function ItemCard({ item, result, selection, skipped, finding, onChoose, onQty, onSkip, onUnskip, onFind }) {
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

  if (skipped) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-3">
        <p className="text-sm text-stone-500"><span className="font-medium capitalize text-stone-700">{item.name}</span> skipped. It's not in your cart or checklist.</p>
        <button type="button" onClick={onUnskip} className="text-sm text-emerald-700 underline">Undo</button>
      </div>
    );
  }

  const options = [result.pick, ...(result.backups || [])].filter(Boolean);
  const alternatives = result.alternatives || [];
  const current = selection?.card;
  const others = [...options, ...alternatives].filter((o) => o.item_id !== current?.item_id);
  const cleanOthers = others.filter((o) => !o.compromise);
  const relaxedOthers = others.filter((o) => o.compromise);
  const oos = result.out_of_stock || [];
  const noPick = !current;

  return (
    <div className={`rounded-xl border bg-white p-4 shadow-sm ${noPick ? "border-orange-300" : "border-stone-200"}`}>
      {header}

      {noPick && result.status === "out_of_stock" && (
        <div className="mb-3 rounded-lg bg-orange-50 p-3 text-sm text-orange-900">
          <p className="font-semibold">Out of stock at your store</p>
          <p>
            {oos.length ? `${oos.length === 1 ? "The best match is" : `${oos.length} matches are`} out of stock. ` : ""}
            {relaxedOthers.length ? "Pick an in-stock option below, or find another product." : "Try Find another, or skip this item and buy it elsewhere."}
          </p>
        </div>
      )}
      {noPick && result.status === "no_clean_match" && (
        <div className="mb-3 rounded-lg bg-orange-50 p-3 text-sm text-orange-900">
          <p className="font-semibold">No in-stock option passed all your filters</p>
          <p>{relaxedOthers.length ? "The closest options are below, with what each one breaks." : "Try Find another, or skip this item."}</p>
        </div>
      )}
      {noPick && result.status === "no_results" && <p className="mb-3 rounded-lg bg-orange-50 p-3 text-sm text-orange-900">Not found at this store. Try Find another with different words, or skip it.</p>}
      {noPick && result.status === "error" && <p className="mb-3 text-sm text-red-700">{result.error}</p>}
      {noPick && result.status === "ok" && <p className="mb-3 text-sm text-stone-600">Not in your cart. Pick one of the options below.</p>}
      {result.find_error && <p className="mb-2 text-sm text-red-700">{result.find_error}</p>}

      {current && <Pick card={current} qty={selection.qty ?? item.pack_count} onQty={onQty} />}
      {current?.compromise && <p className="mt-2 text-sm text-orange-700">You chose a less strict option: {current.compromise}.</p>}
      {current && oos.length > 0 && result.status === "ok" && (
        <p className="mt-2 text-xs text-stone-500">{oos.length} other {oos.length === 1 ? "match is" : "matches are"} out of stock at your store.</p>
      )}

      {cleanOthers.length > 0 && (
        <div className="mt-4 border-t border-stone-100 pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-400">{current ? "Clean backups, tap to swap" : "Clean options, tap to add"}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {cleanOthers.map((o) => <OptionButton key={o.item_id} card={o} onChoose={onChoose} />)}
          </div>
        </div>
      )}

      {relaxedOthers.length > 0 && (
        <div className="mt-4 border-t border-stone-100 pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-orange-700">In stock, less strict</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {relaxedOthers.map((o) => <OptionButton key={o.item_id} card={o} onChoose={onChoose} />)}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-stone-100 pt-3">
        <FindAnother result={result} item={item} finding={finding} onFind={onFind} />
        <button type="button" onClick={onSkip} className="text-sm text-stone-500 underline">Skip this item</button>
        {(result.rejected?.length > 0 || oos.length > 0) && (
          <button type="button" onClick={() => setShowRejected(!showRejected)} className="text-xs text-stone-500 underline">
            {showRejected ? "Hide" : "Show"} what was left out
          </button>
        )}
      </div>

      {showRejected && (
        <ul className="mt-2 space-y-1 text-xs text-stone-600">
          {oos.map((r, i) => (
            <li key={`o${i}`}><a href={r.url} target="_blank" rel="noreferrer" className="underline">{r.title}</a>: out of stock at your store</li>
          ))}
          {(result.rejected || []).map((r, i) => (
            <li key={i}><a href={r.url} target="_blank" rel="noreferrer" className="underline">{r.title}</a>: {r.reasons.join("; ")}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
