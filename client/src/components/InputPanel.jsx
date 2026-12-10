import { useState } from "react";
import { getJson } from "../api.js";
import HealthProfile from "./HealthProfile.jsx";
import MealPicker, { MealPhoto, Stepper } from "./MealPicker.jsx";

const EXAMPLE = "Chicken Parmesan, Beef Stew\nvanilla ice cream, potato chips, biscuits, chicken noodle soup";
const EXTRA_EXAMPLE = "Anything not in the picker, e.g. Shrimp Scampi\nvanilla ice cream, potato chips, bananas";

function PickedMeals({ catalog, picks, setPicks, onBrowse }) {
  const bySlug = new Map((catalog?.meals || []).map((m) => [m.slug, m]));
  const cats = new Map((catalog?.categories || []).map((c) => [c.key, c]));
  const shown = picks.filter((p) => bySlug.has(p.slug));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Meals</span>
        <button type="button" onClick={onBrowse} className="text-sm font-medium text-emerald-700 underline">
          {shown.length ? "Add more" : "Browse"}
        </button>
      </div>
      {shown.length === 0 ? (
        <button type="button" onClick={onBrowse}
          className="flex w-full items-center gap-3 rounded-xl border-2 border-dashed border-emerald-200 bg-emerald-50/50 p-3 text-left hover:bg-emerald-50">
          <span className="text-3xl" aria-hidden>🍽️</span>
          <span><span className="block text-sm font-semibold text-emerald-800">Pick meals from photos</span>
            <span className="text-xs text-stone-500">Chicken parm, beef stew, tacos and more</span></span>
        </button>
      ) : (
        <ul className="space-y-2">
          {shown.map((p) => {
            const m = bySlug.get(p.slug);
            return (
              <li key={p.slug} className="flex items-center gap-2 rounded-lg border border-stone-200 p-1.5">
                <MealPhoto meal={m} category={cats.get(m.category)} compact className="h-11 w-11 shrink-0 overflow-hidden rounded-md" />
                <span className="min-w-0 flex-1 truncate text-sm">{m.title}</span>
                <Stepper value={p.servings} label="srv" onChange={(v) => setPicks((all) => all.map((x) => (x.slug === p.slug ? { ...x, servings: v } : x)))} />
                <button type="button" aria-label={`Remove ${m.title}`} className="px-1 text-stone-400 hover:text-red-600"
                  onClick={() => setPicks((all) => all.filter((x) => x.slug !== p.slug))}>×</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Drawer({ title, badge, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-stone-200">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold">
        <span>{title} {badge ? <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">{badge}</span> : null}</span>
        <span className="text-stone-400">{open ? "−" : "+"}</span>
      </button>
      {open && <div className="border-t border-stone-100 px-4 py-3">{children}</div>}
    </div>
  );
}

export default function InputPanel({ options, prefs, setPrefs, onBuild, busy, catalog, fit }) {
  const [stores, setStores] = useState([]);
  const [picking, setPicking] = useState(false);
  const picks = prefs.meals || [];
  const setPicks = (fn) => setPrefs((p) => ({ ...p, meals: typeof fn === "function" ? fn(p.meals || []) : fn }));
  const hasCatalog = (catalog?.meals || []).length > 0;
  const knownPicks = picks.filter((p) => (catalog?.meals || []).some((m) => m.slug === p.slug));
  const [storeMsg, setStoreMsg] = useState("");
  const set = (patch) => setPrefs((p) => ({ ...p, ...patch }));
  const toggle = (field, key) =>
    setPrefs((p) => ({ ...p, [field]: (p[field] || []).includes(key) ? p[field].filter((k) => k !== key) : [...(p[field] || []), key] }));

  async function findStores() {
    setStoreMsg("Looking up stores…");
    try {
      const { stores } = await getJson(`/api/stores?retailer=${prefs.retailer}&zip=${encodeURIComponent(prefs.zipCode)}`);
      setStores(stores);
      if (stores[0] && !prefs.storeId) set({ storeId: stores[0].store_id });
      setStoreMsg(stores.length ? "" : "No stores found. You can type a store number instead.");
    } catch (e) {
      setStoreMsg(e.message);
    }
  }

  const retailers = options?.retailers || [];
  const label = retailers.find((r) => r.id === prefs.retailer)?.storeLabel || "Store";

  return (
    <form
      className="space-y-4 self-start rounded-2xl border border-stone-200 bg-white p-5 shadow-sm lg:sticky lg:top-4"
      onSubmit={(e) => { e.preventDefault(); onBuild(); }}
    >
      {retailers.length > 1 && (
        <label className="block text-sm font-medium">Store chain
          <select className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" value={prefs.retailer} onChange={(e) => set({ retailer: e.target.value, storeId: "" })}>
            {retailers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
      )}

      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <label className="block text-sm font-medium">ZIP code
          <input inputMode="numeric" maxLength={5} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
            value={prefs.zipCode} onChange={(e) => set({ zipCode: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 30301" />
        </label>
        <button type="button" onClick={findStores} disabled={prefs.zipCode.length !== 5}
          className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-medium text-emerald-800 disabled:opacity-40">Find stores</button>
      </div>
      {storeMsg && <p className="text-xs text-stone-500">{storeMsg}</p>}
      {stores.length > 0 ? (
        <label className="block text-sm font-medium">{label}
          <select className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" value={prefs.storeId} onChange={(e) => set({ storeId: e.target.value })}>
            {stores.map((s) => <option key={s.store_id} value={s.store_id}>{s.name} (#{s.store_id}) {s.address}</option>)}
          </select>
        </label>
      ) : (
        <label className="block text-sm font-medium">{label} number <span className="font-normal text-stone-400">(optional)</span>
          <input inputMode="numeric" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
            value={prefs.storeId} onChange={(e) => set({ storeId: e.target.value.replace(/\D/g, "") })} placeholder="Without one, stock isn't local" />
        </label>
      )}

      {hasCatalog && <PickedMeals catalog={catalog} picks={picks} setPicks={setPicks} onBrowse={() => setPicking(true)} />}
      {picking && <MealPicker catalog={catalog} fit={fit} picks={picks} setPicks={setPicks} onClose={() => setPicking(false)} />}

      <label className="block text-sm font-medium">{hasCatalog ? "Other meals or grocery items" : "Meals and grocery items"}
        <textarea rows={hasCatalog ? 4 : 6} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          value={prefs.rawInput} onChange={(e) => set({ rawInput: e.target.value })} placeholder={hasCatalog ? EXTRA_EXAMPLE : EXAMPLE} />
      </label>
      {!prefs.rawInput && !hasCatalog && (
        <button type="button" className="text-xs text-emerald-700 underline" onClick={() => set({ rawInput: EXAMPLE })}>Use an example</button>
      )}

      <label className="block text-sm font-medium">
        <div className="flex justify-between"><span>Budget</span><span>Cleanest</span></div>
        <input type="range" min={0} max={100} step={10} value={prefs.budget} onChange={(e) => set({ budget: Number(e.target.value) })} className="w-full accent-emerald-700" />
        <p className="text-xs font-normal text-stone-500">Slide left to favor lower prices, right to favor the healthiest pick.</p>
      </label>

      <Drawer title="Custom ban list" badge={prefs.bans?.length ? `${prefs.bans.length} on` : null}>
        <div className="space-y-2">
          {(options?.bans || []).map((b) => (
            <label key={b.key} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 accent-emerald-700" checked={(prefs.bans || []).includes(b.key)} onChange={() => toggle("bans", b.key)} />
              <span><span className="font-medium">{b.label}</span><br /><span className="text-xs text-stone-500">{b.description}</span></span>
            </label>
          ))}
        </div>
      </Drawer>

      <Drawer title="Health profile, allergies and diet"
        badge={(prefs.conditions.length + prefs.allergens.length + prefs.diets.length) || null}>
        <HealthProfile options={options} prefs={prefs} toggle={toggle} />
      </Drawer>

      <button type="submit" disabled={busy || (!prefs.rawInput.trim() && !knownPicks.length)}
        className="w-full rounded-xl bg-emerald-700 py-3 font-semibold text-white shadow hover:bg-emerald-800 disabled:opacity-50">
        {busy ? "Building your list…" : "Build my clean list"}
      </button>
    </form>
  );
}
