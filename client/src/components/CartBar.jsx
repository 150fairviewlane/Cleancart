import { useState } from "react";
import { BottomBar, GhostButton, Icon } from "./ui.jsx";

export default function CartBar({ cart, cartItems, missing = [], retailerName, busy }) {
  const [copied, setCopied] = useState(false);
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
  const urls = cart?.cartUrls || [];
  return (
    <BottomBar>
      <div className="min-w-0 flex-1 pl-1">
        <p className="text-lg font-bold">
          {cartItems.length} {cartItems.length === 1 ? "item" : "items"} · about ${total.toFixed(2)}
        </p>
        {missing.length > 0 ? (
          <p className="truncate text-sm text-[#F5C98A]">{missing.length} {missing.length === 1 ? "item needs" : "items need"} a choice: {missing.map((m) => m.name).join(", ")}</p>
        ) : (
          <p className="text-sm text-[#B9CDBF]">{busy ? "Still checking labels…" : "Prices can differ in store."}</p>
        )}
      </div>
      <GhostButton onClick={copy} disabled={!cartItems.length && !missing.length} className="disabled:opacity-40">
        <Icon name={copied ? "check" : "copy"} />{copied ? "Copied" : "Copy list"}
      </GhostButton>
      {urls.length === 0 ? (
        <span className="inline-flex min-h-13 flex-1 items-center justify-center rounded-2xl bg-sun/40 px-6 text-[17px] font-bold text-white/80 sm:flex-none">
          {busy ? "Filling your cart…" : `Send all to ${retailerName} cart`}
        </span>
      ) : urls.map((url, i) => (
        <a key={url} href={url} target="_blank" rel="noreferrer"
          className="inline-flex min-h-13 flex-1 items-center justify-center gap-2.5 rounded-2xl bg-sun px-6 text-[17px] font-bold text-ink transition hover:bg-sun-dark sm:flex-none">
          Send all to {retailerName} cart{urls.length > 1 ? ` (part ${i + 1})` : ""}{preview ? " (preview)" : ""}
          <Icon name="arrow" strokeWidth={2.4} />
        </a>
      ))}
    </BottomBar>
  );
}
