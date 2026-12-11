import { useState } from "react";
import { postJson } from "../api.js";
import { Icon } from "./ui.jsx";
import { cheaperSwap, saleSavings } from "../../../shared/savings.js";

const usd = (n) => `$${n.toFixed(2)}`;

function SaleTag({ card, className = "" }) {
  const save = saleSavings(card);
  if (!save) return null;
  return <span className={`rounded-full bg-sun px-2.5 py-1 text-[13px] font-bold text-ink ${className}`}>Sale · save {usd(save)}</span>;
}

function ScoreBadge({ card }) {
  if (card.vetting_status === "whole_food") return <span className="rounded-full bg-leaf-soft px-2.5 py-1 text-[13px] font-bold text-leaf-dark">Whole food</span>;
  if (card.vetting_status === "unverified") return <span className="rounded-full bg-sand px-2.5 py-1 text-[13px] font-bold text-muted">Unverified label</span>;
  const s = card.personal_score ?? card.health_score;
  const color = s >= 8 ? "bg-leaf text-white" : s >= 6 ? "bg-sun text-ink" : "bg-clay-soft text-clay";
  return (
    <span className={`rounded-full px-2.5 py-1 text-[13px] font-bold ${color}`}
      title={card.personal_score !== card.health_score ? `Base score ${card.health_score}, adjusted for your health profile` : "Health score"}>
      {s}/10 clean
    </span>
  );
}

function HealthNotes({ notes }) {
  if (!notes?.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {notes.map((n, i) => (
        <li key={i} title={n.condition}
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${n.effect === "penalty" && n.reason.startsWith("Labeled") ? "bg-leaf-soft text-leaf-dark" : n.effect === "penalty" ? "bg-clay-soft text-clay" : "bg-sky-50 text-sky-900"}`}>
          {n.reason}
        </li>
      ))}
    </ul>
  );
}

function Thumb({ src, className }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className={`grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-white ring-1 ring-line ${className}`}>
      {src && !broken ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain p-1.5" />
        : <Icon name="cart" className="h-8 w-8 text-line-strong" />}
    </div>
  );
}

function QtyStepper({ value, onChange }) {
  return (
    <div className="inline-flex items-center rounded-2xl border border-line-strong">
      <button type="button" aria-label="Fewer" disabled={value <= 1} onClick={() => onChange(value - 1)} className="grid h-11 w-11 place-items-center disabled:opacity-30"><Icon name="minus" className="h-4 w-4" strokeWidth={2.5} /></button>
      <span className="min-w-7 text-center font-semibold tabular-nums">{value}</span>
      <button type="button" aria-label="More" disabled={value >= 24} onClick={() => onChange(value + 1)} className="grid h-11 w-11 place-items-center disabled:opacity-30"><Icon name="plus" className="h-4 w-4" strokeWidth={2.5} /></button>
    </div>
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
    <div className="space-y-3">
      <div className="flex gap-4">
        <Thumb src={card.thumbnail} className="h-24 w-24 sm:h-28 sm:w-28" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <ScoreBadge card={card} />
            {card.reformulated_note && <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[13px] font-semibold text-violet-800">Newly reformulated: {card.reformulated_note}</span>}
            <SaleTag card={card} />
            {card.store_brand && <span className="rounded-full bg-sand px-2.5 py-1 text-[13px] font-semibold text-ink">Store brand</span>}
            {card.demo && <span className="rounded-full bg-clay-soft px-2.5 py-1 text-xs font-semibold text-clay">Demo</span>}
          </div>
          <h3 className="text-[17px] leading-snug font-semibold">{card.title}</h3>
          <p className="text-[15px] text-muted">
            <span className="text-lg font-bold text-ink">{card.price != null ? usd(card.price) : "Price unavailable"}</span>
            {saleSavings(card) > 0 && <s className="ml-1.5">{usd(card.was_price)}</s>}
            {card.price_per_unit && <span> · {card.price_per_unit}</span>}
          </p>
          {card.need_text && card.package_size && (
            <p className="text-sm font-medium text-leaf">
              Need {card.need_text} · this is {card.package_size}{card.suggested_qty > 1 ? `, so buy ${card.suggested_qty}` : ""}
            </p>
          )}
        </div>
      </div>
      {card.win_reason && <p className="text-[15px] leading-relaxed text-ink/80"><span className="font-semibold text-ink">Why it won:</span> {card.win_reason}</p>}
      {card.vetting_status === "unverified" && <p className="text-[15px] text-muted">We couldn't find this label's ingredients. Check the package before you buy.</p>}
      <HealthNotes notes={card.health_notes} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] font-semibold">
        <a href={card.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-leaf underline-offset-4 hover:underline">View at store</a>
        {card.ingredients_text && <button type="button" onClick={() => setShowIngr(!showIngr)} className="min-h-11 text-leaf underline-offset-4 hover:underline">{showIngr ? "Hide ingredients" : "Ingredients"}</button>}
        {card.vetting_status !== "whole_food" && <button type="button" onClick={labelChanged} className="min-h-11 font-medium text-muted underline-offset-4 hover:underline">Label changed?</button>}
        <span className="flex-1" />
        <QtyStepper value={qty} onChange={(v) => onQty(v)} />
      </div>
      {refresh && <p className="text-sm text-muted">{refresh}</p>}
      {showIngr && <p className="rounded-2xl bg-cream p-3 text-sm leading-relaxed text-muted">{card.ingredients_text}</p>}
    </div>
  );
}

function OptionButton({ card, onChoose }) {
  return (
    <button type="button" onClick={() => onChoose(card)}
      className="flex min-h-16 items-center gap-3 rounded-2xl bg-white p-2 pr-3 text-left ring-1 ring-line transition hover:ring-2 hover:ring-leaf">
      <Thumb src={card.thumbnail} className="h-12 w-12 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{card.title}</p>
        <p className="text-[13px] text-muted">
          {card.price != null ? usd(card.price) : ""}
          {saleSavings(card) > 0 && <span className="font-semibold text-ink"> · sale, save {usd(saleSavings(card))}</span>}
          {card.store_brand && " · store brand"}
          {card.vetting_status === "unverified" ? " · unverified" : card.personal_score != null ? ` · ${card.personal_score}/10` : ""}
        </p>
        {card.compromise && <p className="text-xs text-clay">{card.compromise}</p>}
      </div>
      <span className="shrink-0 text-[13px] font-bold text-leaf">Swap</span>
    </button>
  );
}

function FindAnother({ result, item, finding, onFind }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(result?.search_query || item.search_query || item.name);
  if (!open) {
    return (
      <>
        <button type="button" disabled={finding} onClick={() => onFind()}
          className="min-h-11 rounded-2xl bg-ink px-4 text-[15px] font-semibold text-white disabled:opacity-50">
          {finding ? "Searching…" : "Find another"}
        </button>
        <button type="button" disabled={finding} onClick={() => setOpen(true)} className="min-h-11 px-1 text-[15px] font-semibold text-leaf disabled:opacity-50">
          Search different words
        </button>
      </>
    );
  }
  return (
    <form className="flex w-full gap-2" onSubmit={(e) => { e.preventDefault(); onFind(q); setOpen(false); }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search for"
        className="min-h-11 min-w-0 flex-1 rounded-2xl border border-line-strong px-3 text-base outline-none focus:border-leaf" />
      <button type="submit" disabled={finding || !q.trim()} className="min-h-11 rounded-2xl bg-leaf px-4 font-semibold text-white disabled:opacity-50">Search</button>
      <button type="button" onClick={() => setOpen(false)} className="min-h-11 px-1 text-muted">Cancel</button>
    </form>
  );
}

export default function ItemCard({ item, result, selection, skipped, finding, onChoose, onQty, onSkip, onUnskip, onFind }) {
  const [showRejected, setShowRejected] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const header = (
    <div className="flex items-baseline justify-between gap-3">
      <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">
        <span className="text-ink">{item.name}</span> {item.quantity_text && <span className="font-medium normal-case tracking-normal">· {item.quantity_text}</span>}
      </p>
      {item.from_meals?.length > 0 && <p className="truncate text-[13px] text-muted">for {item.from_meals.join(", ")}</p>}
    </div>
  );
  const shell = "flex flex-col gap-4 rounded-[22px] bg-white p-4 sm:p-5";

  if (!result) {
    return (
      <article className={`${shell} shadow-[0_0_0_1px_var(--color-line)]`}>
        {header}
        <div className="flex animate-pulse gap-4"><div className="h-24 w-24 rounded-2xl bg-sand" /><div className="flex-1 space-y-2.5 pt-1"><div className="h-4 w-1/3 rounded-full bg-sand" /><div className="h-4 w-3/4 rounded-full bg-sand" /><div className="h-4 w-1/4 rounded-full bg-sand" /></div></div>
        <p className="text-sm text-muted">Checking labels…</p>
      </article>
    );
  }

  if (skipped) {
    return (
      <article className="flex items-center justify-between gap-3 rounded-[22px] border-2 border-dashed border-line-strong px-5 py-4">
        <p className="text-[15px] text-muted">
          <span className="font-semibold text-ink capitalize">{item.name}</span>: you have this at home, so it's not in your cart.
          {skipped === "pantry" && " We remembered it from last time."}
        </p>
        <button type="button" onClick={onUnskip} className="min-h-11 shrink-0 px-2 font-semibold text-leaf">Add to cart</button>
      </article>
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
  const qty = current ? selection.qty ?? current.suggested_qty ?? item.pack_count : 1;
  const swap = current && !current.compromise ? cheaperSwap(current, qty, options) : null;
  const shownClean = showMore ? cleanOthers : cleanOthers.slice(0, 2);

  return (
    <article className={`${shell} ${noPick ? "shadow-[0_0_0_2px_var(--color-clay-line)]" : "shadow-[0_0_0_1px_var(--color-line)]"}`}>
      {header}

      {noPick && result.status === "out_of_stock" && (
        <div className="rounded-2xl bg-clay-soft p-4 text-[15px] text-clay">
          <p className="font-bold">Out of stock at your store</p>
          <p className="mt-0.5">
            {oos.length ? `${oos.length === 1 ? "The best match is" : `${oos.length} matches are`} out of stock. ` : ""}
            {relaxedOthers.length || cleanOthers.length ? "Pick an in-stock option below, or find another product." : "Try Find another, or skip it and buy it elsewhere."}
          </p>
        </div>
      )}
      {noPick && result.status === "no_clean_match" && (
        <div className="rounded-2xl bg-clay-soft p-4 text-[15px] text-clay">
          <p className="font-bold">No in-stock option passed all your filters</p>
          <p className="mt-0.5">{relaxedOthers.length ? "The closest options are below, with what each one breaks." : "Try Find another, or skip this item."}</p>
        </div>
      )}
      {noPick && result.status === "no_results" && <p className="rounded-2xl bg-clay-soft p-4 text-[15px] text-clay">Not found at this store. Try Find another with different words, or skip it.</p>}
      {noPick && result.status === "error" && <p className="text-[15px] text-red-700">{result.error}</p>}
      {noPick && result.status === "ok" && <p className="text-[15px] text-muted">Not in your cart. Pick one of the options below.</p>}
      {result.find_error && <p className="text-sm text-red-700">{result.find_error}</p>}

      {current && <Pick card={current} qty={qty} onQty={onQty} />}
      {swap && (
        <button type="button" onClick={() => onChoose(swap.card)}
          className="flex min-h-14 items-center gap-3 rounded-2xl bg-sun/25 p-3 text-left ring-1 ring-sun transition hover:bg-sun/40">
          <Icon name="cart" className="h-5 w-5 shrink-0 text-ink" />
          <span className="min-w-0 flex-1 text-[15px]">
            <span className="font-bold">Save {usd(swap.save)}</span>
            {swap.basis === "need" ? " and still cover the recipe: " : " for the same amount: "}
            <span className="font-semibold">{swap.card.title}</span>
            {swap.card.store_brand && " (store brand)"}
          </span>
          <span className="shrink-0 text-[13px] font-bold text-leaf">Swap</span>
        </button>
      )}
      {current?.compromise && <p className="text-[15px] text-clay">You chose a less strict option: {current.compromise}.</p>}
      {current && oos.length > 0 && result.status === "ok" && (
        <p className="text-[13px] text-muted">{oos.length} other {oos.length === 1 ? "match is" : "matches are"} out of stock at your store.</p>
      )}

      {cleanOthers.length > 0 && (
        <div className="space-y-2.5 border-t border-line pt-4">
          <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-muted">{current ? "Clean backups" : "Clean options, tap to add"}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {shownClean.map((o) => <OptionButton key={o.item_id} card={o} onChoose={onChoose} />)}
          </div>
          {cleanOthers.length > 2 && (
            <button type="button" onClick={() => setShowMore(!showMore)} className="min-h-10 text-sm font-semibold text-leaf">
              {showMore ? "Show fewer" : `Show ${cleanOthers.length - 2} more`}
            </button>
          )}
        </div>
      )}

      {relaxedOthers.length > 0 && (
        <div className="space-y-2.5 border-t border-line pt-4">
          <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-clay">In stock, less strict</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {relaxedOthers.map((o) => <OptionButton key={o.item_id} card={o} onChoose={onChoose} />)}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-4">
        <FindAnother result={result} item={item} finding={finding} onFind={onFind} />
        <button type="button" onClick={onSkip} className="min-h-11 px-1 text-[15px] font-medium text-muted">I have this at home</button>
        {(result.rejected?.length > 0 || oos.length > 0) && (
          <button type="button" onClick={() => setShowRejected(!showRejected)} className="min-h-11 px-1 text-sm text-muted underline underline-offset-4">
            {showRejected ? "Hide" : "Show"} what was left out
          </button>
        )}
      </div>

      {showRejected && (
        <ul className="space-y-1.5 rounded-2xl bg-cream p-3 text-[13px] text-muted">
          {oos.map((r, i) => (
            <li key={`o${i}`}><a href={r.url} target="_blank" rel="noreferrer" className="underline">{r.title}</a>: out of stock at your store</li>
          ))}
          {(result.rejected || []).map((r, i) => (
            <li key={i}><a href={r.url} target="_blank" rel="noreferrer" className="underline">{r.title}</a>: {r.reasons.join("; ")}</li>
          ))}
        </ul>
      )}
    </article>
  );
}
