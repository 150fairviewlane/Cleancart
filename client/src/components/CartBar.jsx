import { useState } from "react";
import { BottomBar, GhostButton, Icon } from "./ui.jsx";
import { cartSaleSavings } from "../../../shared/savings.js";

export default function CartBar({ cart, cartItems, missing = [], retailerName, busy }) {
  const [copied, setCopied] = useState(false);
  const total = cartItems.reduce((sum, c) => sum + (c.card.price || 0) * c.qty, 0);
  const saved = cartSaleSavings(cartItems);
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
      <div className="min-w-0 basis-full pl-1 sm:basis-auto sm:flex-1">
        <p className="text-lg font-bold">
          {cartItems.length} {cartItems.length === 1 ? "item" : "items"} · about ${total.toFixed(2)}
          {saved > 0 && <span className="ml-2 rounded-full bg-sun px-2 py-0.5 text-sm text-ink">You save ${saved.toFixed(2)}</span>}
        </p>
        {missing.length > 0 ? (
          <p className="truncate text-sm text-[#F5C98A]">{missing.length} {missing.length === 1 ? "item needs" : "items need"} a choice: {missing.map((m) => m.name).join(", ")}</p>
        ) : (
          <p className="text-sm text-[#B9CDBF]">{busy ? "Still checking labels…" : "Prices can differ in store."}</p>
        )}
      </div>
      <GhostButton onClick={copy} disabled={!cartItems.length && !missing.length} className="disabled:opacity-40">
        <Icon name={copied ? "check" : "copy"} /><span className="sr-only sm:not-sr-only">{copied ? "Copied" : "Copy list"}</span>
      </GhostButton>
      {urls.length === 0 ? (
        <span className="inline-flex min-h-13 flex-1 items-center justify-center whitespace-nowrap rounded-2xl bg-sun/40 px-5 text-[17px] font-bold text-white/80 sm:flex-none">
          {busy ? "Filling your cart…" : `Send all to ${retailerName}`}
        </span>
      ) : urls.map((url, i) => (
        <a key={url} href={url} target="_blank" rel="noreferrer"
          className="inline-flex min-h-13 flex-1 items-center justify-center gap-2.5 whitespace-nowrap rounded-2xl bg-sun px-5 text-[17px] font-bold text-ink transition hover:bg-sun-dark sm:flex-none">
          {urls.length > 1 ? `Send part ${i + 1} to ${retailerName}` : `Send all to ${retailerName}`}
          {preview && <span className="hidden font-medium sm:inline">(preview)</span>}
          <Icon name="arrow" strokeWidth={2.4} />
        </a>
      ))}
    </BottomBar>
  );
}
