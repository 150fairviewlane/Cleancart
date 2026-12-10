import { useState } from "react";

export default function CartBar({ cart, cartItems, missing = [], retailerName }) {
  const [copied, setCopied] = useState(false);
  if (!cartItems.length && !missing.length) return null;

  const total = cartItems.reduce((sum, c) => sum + (c.card.price || 0) * c.qty, 0);
  const checklist = cartItems
    .map((c) => `[ ] ${c.qty} x ${c.card.title}${c.card.price != null ? ` ($${c.card.price.toFixed(2)})` : ""}\n    ${c.card.url}`)
    .join("\n");
  // Items with nothing in the cart still belong on the shopping list.
  const stillNeed = missing.map((it) => `[ ] ${it.quantity_text || it.pack_count} ${it.name} (not in ${retailerName} cart)`).join("\n");

  async function copy() {
    try {
      const text = [`CleanCart list (${retailerName})`, checklist, stillNeed && `Still need, buy elsewhere:\n${stillNeed}`].filter(Boolean).join("\n\n");
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked */ }
  }

  const preview = cart?.mode === "mock";
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-white/95 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="text-sm">
          <p className="font-semibold">{cartItems.length} items · about ${total.toFixed(2)}</p>
          {missing.length > 0 ? (
            <p className="text-xs text-orange-700">{missing.length} {missing.length === 1 ? "item needs" : "items need"} a choice: {missing.map((m) => m.name).join(", ")}</p>
          ) : (
            <p className="text-xs text-stone-500">Prices can differ in store.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copy} className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium">
            {copied ? "Copied" : "Copy checklist"}
          </button>
          {(cart?.cartUrls || []).map((url, i) => (
            <a key={url} href={url} target="_blank" rel="noreferrer"
              className="rounded-xl bg-sky-700 px-5 py-2 text-sm font-semibold text-white shadow hover:bg-sky-800">
              Send all to {retailerName} cart{cart.cartUrls.length > 1 ? ` (part ${i + 1})` : ""}{preview ? " (Preview link)" : ""}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
