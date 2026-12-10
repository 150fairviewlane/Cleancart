import { useMemo, useState } from "react";
import { getJson } from "../api.js";
import HealthProfile from "./HealthProfile.jsx";
import { MealPhoto } from "./MealPicker.jsx";
import { BottomBar, Card, GhostButton, Icon, PrimaryButton, Stepper } from "./ui.jsx";

const BUDGET = [
  { value: 20, label: "Save money" },
  { value: 60, label: "Balanced" },
  { value: 100, label: "Cleanest" },
];
const nearestBudget = (v) => BUDGET.reduce((a, b) => (Math.abs(b.value - v) < Math.abs(a.value - v) ? b : a)).value;

const inputCls = "min-h-13 w-full min-w-0 rounded-2xl border border-line-strong bg-white px-4 text-[17px] outline-none focus:border-leaf focus:ring-4 focus:ring-leaf/15";

function Disclosure({ title, badge, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl ring-1 ring-line ring-inset">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left text-base font-semibold">
        <span>{title}{badge ? <span className="ml-2 rounded-full bg-leaf-soft px-2.5 py-0.5 text-[13px] text-leaf-dark">{badge}</span> : null}</span>
        <Icon name="chevron" className={`h-5 w-5 text-muted transition ${open ? "rotate-90" : ""}`} />
      </button>
      {open && <div className="border-t border-line px-4 py-4">{children}</div>}
    </div>
  );
}

export default function SetupStep({ options, catalog, prefs, setPrefs, onBack, onBuild, busy }) {
  const [stores, setStores] = useState([]);
  const [storeMsg, setStoreMsg] = useState("");
  const set = (patch) => setPrefs((p) => ({ ...p, ...patch }));
  const toggle = (field, key) =>
    setPrefs((p) => ({ ...p, [field]: (p[field] || []).includes(key) ? p[field].filter((k) => k !== key) : [...(p[field] || []), key] }));

  const bySlug = useMemo(() => new Map((catalog?.meals || []).map((m) => [m.slug, m])), [catalog]);
  const cats = useMemo(() => new Map((catalog?.categories || []).map((c) => [c.key, c])), [catalog]);
  const picks = (prefs.meals || []).filter((p) => bySlug.has(p.slug));
  const setPicks = (fn) => setPrefs((p) => ({ ...p, meals: fn(p.meals || []) }));
  const canBuild = picks.length > 0 || prefs.rawInput.trim();

  const retailers = options?.retailers || [];
  const retailer = retailers.find((r) => r.id === prefs.retailer);
  const label = retailer?.storeLabel || "Store";
  const profileCount = prefs.conditions.length + prefs.allergens.length + prefs.diets.length;

  async function findStores(e) {
    e?.preventDefault();
    if (prefs.zipCode.length !== 5) return;
    setStoreMsg("Looking up stores…");
    try {
      const { stores } = await getJson(`/api/stores?retailer=${prefs.retailer}&zip=${encodeURIComponent(prefs.zipCode)}`);
      setStores(stores);
      if (stores[0] && !stores.some((s) => s.store_id === prefs.storeId)) set({ storeId: stores[0].store_id });
      setStoreMsg(stores.length ? "" : "No stores found. You can type a store number instead.");
    } catch (err) {
      setStoreMsg(err.message);
    }
  }

  return (
    <>
      <main className="mx-auto max-w-6xl space-y-7 px-4 pt-8 pb-44 sm:px-8 sm:pt-10">
        <div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.12em] text-leaf">Step 2 of 3</p>
          <h1 className="font-display text-4xl leading-tight font-extrabold tracking-tight sm:text-5xl">Where you shop, and what you avoid</h1>
        </div>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-col gap-6 lg:flex-[1_1_0]">
            <Card>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-2xl font-semibold">Your meals</h2>
                <button type="button" onClick={onBack} className="min-h-11 px-1 font-semibold text-leaf underline-offset-4 hover:underline">+ Add more</button>
              </div>
              {picks.length === 0 && <p className="text-muted">No pictured meals picked.</p>}
              <ul className="space-y-3">
                {picks.map((p) => {
                  const m = bySlug.get(p.slug);
                  return (
                    <li key={p.slug} className="flex items-center gap-3">
                      <MealPhoto meal={m} category={cats.get(m.category)} compact className="h-16 w-16 shrink-0 rounded-2xl" />
                      <span className="min-w-0 flex-1 text-[17px] leading-tight font-semibold">{m.title}</span>
                      <Stepper value={p.servings} label="" onChange={(v) => setPicks((all) => all.map((x) => (x.slug === p.slug ? { ...x, servings: v } : x)))} />
                      <button type="button" aria-label={`Remove ${m.title}`} onClick={() => setPicks((all) => all.filter((x) => x.slug !== p.slug))}
                        className="grid h-11 w-9 place-items-center text-muted hover:text-red-700"><Icon name="x" /></button>
                    </li>
                  );
                })}
              </ul>
              {picks.length > 0 && <p className="mt-3 text-sm text-muted">Numbers are servings for each meal.</p>}
              {prefs.rawInput.trim() && (
                <label className="mt-5 block">
                  <span className="text-[13px] font-semibold uppercase tracking-[0.1em] text-muted">Also on your list</span>
                  <textarea rows={2} value={prefs.rawInput} onChange={(e) => set({ rawInput: e.target.value })}
                    className="mt-2 w-full rounded-2xl border border-line-strong bg-cream/50 px-4 py-3 text-base outline-none focus:border-leaf focus:ring-4 focus:ring-leaf/15" />
                </label>
              )}
            </Card>

            <Card>
              <h2 className="mb-4 font-display text-2xl font-semibold">Your {retailer?.name || "Walmart"}</h2>
              {retailers.length > 1 && (
                <label className="mb-3 block text-sm font-semibold text-muted">Store chain
                  <select className={`${inputCls} mt-1.5`} value={prefs.retailer} onChange={(e) => set({ retailer: e.target.value, storeId: "" })}>
                    {retailers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </label>
              )}
              <form className="flex gap-2.5" onSubmit={findStores}>
                <label className="min-w-0 flex-1">
                  <span className="sr-only">ZIP code</span>
                  <input inputMode="numeric" autoComplete="postal-code" maxLength={5} className={inputCls} placeholder="ZIP code"
                    value={prefs.zipCode} onChange={(e) => set({ zipCode: e.target.value.replace(/\D/g, "") })} />
                </label>
                <button type="submit" disabled={prefs.zipCode.length !== 5}
                  className="min-h-13 shrink-0 rounded-2xl bg-ink px-5 font-semibold text-white disabled:opacity-40">Find stores</button>
              </form>
              {storeMsg && <p className="mt-2 text-sm text-muted">{storeMsg}</p>}
              {stores.length > 0 ? (
                <div className="mt-4 space-y-2.5" role="radiogroup" aria-label={label}>
                  {stores.slice(0, 5).map((s) => {
                    const on = prefs.storeId === s.store_id;
                    return (
                      <button key={s.store_id} type="button" role="radio" aria-checked={on} onClick={() => set({ storeId: s.store_id })}
                        className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left transition ${on ? "bg-leaf-soft/60 ring-2 ring-leaf" : "ring-1 ring-line hover:ring-leaf/40"}`}>
                        <Icon name="pin" className={`h-5 w-5 shrink-0 ${on ? "text-leaf" : "text-muted"}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold">{s.name} <span className="font-normal text-muted">#{s.store_id}</span></span>
                          {s.address && <span className="block truncate text-sm text-muted">{s.address}</span>}
                        </span>
                        <span className={`h-5.5 w-5.5 shrink-0 rounded-full ${on ? "border-[7px] border-leaf" : "border-2 border-line-strong"}`} />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <label className="mt-4 block text-sm font-semibold text-muted">{label} number <span className="font-normal">(optional, for local stock)</span>
                  <input inputMode="numeric" className={`${inputCls} mt-1.5`} placeholder="Find stores above, or type it here"
                    value={prefs.storeId} onChange={(e) => set({ storeId: e.target.value.replace(/\D/g, "") })} />
                </label>
              )}
            </Card>
          </div>

          <Card className="min-w-0 lg:flex-[1.3_1_0]">
            <div className="mb-5">
              <h2 className="font-display text-2xl font-semibold">Health profile</h2>
              <p className="mt-1 text-[15px] text-muted">Saved only on this device. Picks follow general guidelines, not medical advice.</p>
            </div>
            <HealthProfile options={options} prefs={prefs} toggle={toggle} />

            <div className="mt-7">
              <h3 className="mb-2.5 text-[13px] font-semibold uppercase tracking-[0.1em] text-muted">When price and cleanliness compete</h3>
              <div className="grid grid-cols-3 gap-1 rounded-2xl bg-sand p-1" role="radiogroup" aria-label="Budget or cleanest">
                {BUDGET.map((b) => {
                  const on = nearestBudget(prefs.budget) === b.value;
                  return (
                    <button key={b.value} type="button" role="radio" aria-checked={on} onClick={() => set({ budget: b.value })}
                      className={`min-h-12 rounded-xl text-[15px] font-semibold transition ${on ? "bg-white text-ink shadow-[0_2px_6px_rgba(28,43,34,0.12)]" : "text-muted"}`}>
                      {b.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6">
              <Disclosure title="Ingredient ban list" badge={prefs.bans?.length ? `${prefs.bans.length} on` : null}>
                <div className="space-y-1">
                  {(options?.bans || []).map((b) => (
                    <label key={b.key} className="flex min-h-11 items-start gap-3 py-1.5">
                      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-leaf" checked={(prefs.bans || []).includes(b.key)} onChange={() => toggle("bans", b.key)} />
                      <span><span className="font-semibold">{b.label}</span><br /><span className="text-sm text-muted">{b.description}</span></span>
                    </label>
                  ))}
                </div>
              </Disclosure>
            </div>
          </Card>
        </div>
      </main>

      <BottomBar>
        <GhostButton onClick={onBack}><Icon name="back" />Back</GhostButton>
        <p className="hidden min-w-0 flex-1 text-[15px] text-[#B9CDBF] sm:block">
          {profileCount ? `We'll check every label against your ${profileCount} health ${profileCount === 1 ? "setting" : "settings"}.` : "We'll check every label for the ingredients you ban."}
        </p>
        <PrimaryButton onClick={onBuild} disabled={busy || !canBuild} className="flex-1 sm:flex-none">
          {busy ? "Building…" : "Build my clean cart"} <Icon name="arrow" strokeWidth={2.4} />
        </PrimaryButton>
      </BottomBar>
    </>
  );
}
