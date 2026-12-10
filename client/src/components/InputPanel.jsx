import { useState } from "react";
import { getJson } from "../api.js";
import HealthProfile from "./HealthProfile.jsx";

const EXAMPLE = "Chicken Parmesan, Beef Stew\nvanilla ice cream, potato chips, biscuits, chicken noodle soup";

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

export default function InputPanel({ options, prefs, setPrefs, onBuild, busy }) {
  const [stores, setStores] = useState([]);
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

      <label className="block text-sm font-medium">Meals and grocery items
        <textarea rows={6} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          value={prefs.rawInput} onChange={(e) => set({ rawInput: e.target.value })} placeholder={EXAMPLE} />
      </label>
      {!prefs.rawInput && (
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

      <button type="submit" disabled={busy || !prefs.rawInput.trim()}
        className="w-full rounded-xl bg-emerald-700 py-3 font-semibold text-white shadow hover:bg-emerald-800 disabled:opacity-50">
        {busy ? "Building your list…" : "Build my clean list"}
      </button>
    </form>
  );
}
