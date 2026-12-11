import { useEffect, useMemo, useRef, useState } from "react";
import { getJson, postJson, streamBuildList } from "./api.js";
import { useLocalStorage } from "./useLocalStorage.js";
import { pantryKey } from "../../shared/savings.js";
import MealsStep from "./components/MealsStep.jsx";
import SetupStep from "./components/SetupStep.jsx";
import ResultsView from "./components/ResultsView.jsx";
import CartBar from "./components/CartBar.jsx";
import Disclaimer from "./components/Disclaimer.jsx";
import { Icon, Logo } from "./components/ui.jsx";

// Every product id shown for an item, so "Find another" never repeats one.
const shownIds = (r) => [r.pick, ...(r.backups || []), ...(r.alternatives || [])].filter(Boolean).map((c) => c.item_id);

const STEPS = [
  { key: "meals", label: "Meals" },
  { key: "setup", label: "Store & health" },
  { key: "cart", label: "Your cart" },
];

function StepNav({ step, setStep, canSetup, canCart }) {
  const at = STEPS.findIndex((s) => s.key === step);
  return (
    <nav aria-label="Steps" className="flex flex-1 justify-center gap-1 sm:gap-2">
      {STEPS.map((s, i) => {
        const current = s.key === step;
        const done = i < at;
        const enabled = s.key === "meals" || (s.key === "setup" && canSetup) || (s.key === "cart" && canCart);
        return (
          <button key={s.key} type="button" disabled={!enabled || current} onClick={() => setStep(s.key)} aria-current={current ? "step" : undefined}
            className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-3 text-[15px] font-semibold transition sm:px-4 ${
              current ? "bg-ink text-white" : done ? "text-leaf hover:bg-leaf-soft" : "text-muted disabled:opacity-60"}`}>
            <span className={`grid h-6 w-6 place-items-center rounded-full text-[13px] ${
              current ? "bg-white text-ink" : done ? "bg-leaf text-white" : "ring-[1.5px] ring-line-strong"}`}>
              {done ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={4} /> : i + 1}
            </span>
            <span className={current ? "" : "hidden md:inline"}>{s.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export default function App() {
  const [step, setStepRaw] = useState("meals");
  const setStep = (s) => { setStepRaw(s); window.scrollTo({ top: 0 }); };
  const [options, setOptions] = useState(null);
  const [prefs, setPrefs] = useLocalStorage("cleancart.prefs", {
    retailer: "walmart", zipCode: "", storeId: "", rawInput: "", meals: [], budget: 70,
    bans: null, allergens: [], diets: [], conditions: [],
  });
  const [run, setRun] = useState(null); // { items, results, meta, done, error }
  const [selections, setSelections] = useState({}); // key -> { card, qty }
  const [skipped, setSkipped] = useState({}); // key -> true when the user has it, "pantry" when remembered
  // Items the user said they have at home. Kept in this browser, reused next time.
  const [pantry, setPantry] = useLocalStorage("cleancart.pantry", []);
  const pantryRef = useRef(new Set());
  const [finding, setFinding] = useState({}); // key -> true while "Find another" runs
  const [cart, setCart] = useState(null);
  const abortRef = useRef(null);
  const [catalog, setCatalog] = useState(null); // { categories, meals }
  const [fit, setFit] = useState(null); // slug -> { good, warn, conflicts }

  useEffect(() => {
    getJson("/api/options").then((o) => {
      setOptions(o);
      setPrefs((p) => ({ ...p, bans: p.bans ?? o.bans.filter((b) => b.default).map((b) => b.key) }));
    }).catch((e) => setRun({ error: e.message }));
    getJson("/api/meals").then(setCatalog).catch(() => setCatalog({ categories: [], meals: [] }));
  }, []);

  // Profile tags on meal cards. The profile goes in the request body, not the URL.
  const profileKey = JSON.stringify([prefs.conditions, prefs.allergens, prefs.diets]);
  useEffect(() => {
    if (!catalog?.meals?.length) return;
    if (!prefs.conditions.length && !prefs.allergens.length && !prefs.diets.length) return setFit(null);
    const t = setTimeout(() => {
      postJson("/api/meals/fit", { conditions: prefs.conditions, allergens: prefs.allergens, diets: prefs.diets })
        .then((r) => setFit(r.fit)).catch(() => setFit(null));
    }, 300);
    return () => clearTimeout(t);
  }, [catalog, profileKey]);

  async function buildList() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSelections({});
    setSkipped({});
    setCart(null);
    setRun({ items: [], results: {}, meta: null, done: false, error: null, started: Date.now() });
    try {
      await streamBuildList(prefs, (ev) => {
        if (ev.type === "meta") setRun((r) => ({ ...r, meta: ev }));
        if (ev.type === "items") {
          setRun((r) => ({ ...r, items: ev.items, pantry: ev.pantry_staples_assumed, parser: ev.parser, meals: ev.meals || [] }));
          const have = new Set(pantry);
          const atHome = ev.items.filter((it) => have.has(pantryKey(it.name))).map((it) => it.key);
          pantryRef.current = new Set(atHome);
          setSkipped(Object.fromEntries(atHome.map((k) => [k, "pantry"])));
        }
        if (ev.type === "item_result") {
          setRun((r) => ({ ...r, results: { ...r.results, [ev.key]: { ...ev, seen: shownIds(ev) } } }));
          if (ev.pick && !pantryRef.current.has(ev.key)) setSelections((s) => ({ ...s, [ev.key]: { card: ev.pick, qty: null } }));
        }
        if (ev.type === "error") setRun((r) => ({ ...r, error: ev.error }));
        if (ev.type === "done") setRun((r) => ({ ...r, done: true, elapsed: ev.elapsed_ms }));
      }, controller.signal);
    } catch (e) {
      if (e.name !== "AbortError") setRun((r) => ({ ...r, error: e.message, done: true }));
    }
  }

  // Quantity defaults to the parser's pack count until the user changes it.
  const cartItems = useMemo(() => {
    if (!run?.items) return [];
    return run.items
      .filter((it) => selections[it.key]?.card)
      .map((it) => ({ item: it, card: selections[it.key].card, qty: selections[it.key].qty ?? selections[it.key].card.suggested_qty ?? it.pack_count }));
  }, [run?.items, selections]);

  // Rebuild the cart link whenever the selection or quantities change.
  useEffect(() => {
    if (!cartItems.length) return setCart(null);
    const t = setTimeout(() => {
      postJson("/api/cart-link", {
        retailer: run?.meta?.retailer?.id || prefs.retailer,
        storeId: prefs.storeId,
        items: cartItems.map((c) => ({ item_id: c.card.item_id, qty: c.qty })),
      }).then(setCart).catch(() => setCart(null));
    }, 250);
    return () => clearTimeout(t);
  }, [cartItems, prefs.storeId]);

  const choose = (key, card) => {
    setSelections((s) => ({ ...s, [key]: { ...s[key], card } }));
    setSkipped((s) => ({ ...s, [key]: false }));
  };
  const setQty = (key, qty) => setSelections((s) => ({ ...s, [key]: { ...s[key], qty: Math.max(1, Math.min(24, qty)) } }));
  const itemName = (key) => run?.items?.find((i) => i.key === key)?.name;
  const skip = (key) => {
    const k = pantryKey(itemName(key));
    if (k) setPantry((p) => (p.includes(k) ? p : [...p, k].slice(-200)));
    setSelections((s) => { const n = { ...s }; delete n[key]; return n; });
    setSkipped((s) => ({ ...s, [key]: true }));
  };
  const unskip = (key) => {
    const k = pantryKey(itemName(key));
    setPantry((p) => p.filter((x) => x !== k));
    pantryRef.current.delete(key);
    setSkipped((s) => ({ ...s, [key]: false }));
    const r = run?.results?.[key];
    if (r?.pick) choose(key, r.pick);
  };

  // "Find another": same search skipping what was already shown, or a new phrase.
  async function findAnother(key, query) {
    const item = run.items.find((i) => i.key === key);
    const prev = run.results[key];
    const sameSearch = !query || query.trim().toLowerCase() === (prev?.search_query || item.search_query || "").toLowerCase();
    setFinding((f) => ({ ...f, [key]: true }));
    try {
      const r = await postJson("/api/find-item", {
        ...prefs,
        item: { key, name: item.name, search_query: item.search_query, kind: item.kind, category: item.category, quantity_text: item.quantity_text, need_ml: item.need_ml, need_volume: item.need_volume },
        query: query || prev?.search_query || item.search_query,
        excludeIds: sameSearch ? prev?.seen || [] : [],
      });
      const seen = [...new Set([...(sameSearch ? prev?.seen || [] : []), ...shownIds(r)])];
      setRun((run) => ({ ...run, results: { ...run.results, [key]: { ...r, seen } } }));
      // Keep the current choice in the cart; new results show up as swap options.
      if (r.pick && !selections[key]?.card) choose(key, r.pick);
    } catch (e) {
      setRun((run) => ({ ...run, results: { ...run.results, [key]: { ...run.results[key], find_error: e.message } } }));
    } finally {
      setFinding((f) => ({ ...f, [key]: false }));
    }
  }

  // Items still needed: not in the cart and not skipped.
  const missing = useMemo(
    () => (run?.items || []).filter((it) => run.results?.[it.key] && !selections[it.key]?.card && !skipped[it.key]),
    [run, selections, skipped]
  );

  const knownPicks = (prefs.meals || []).filter((p) => (catalog?.meals || []).some((m) => m.slug === p.slug));
  const hasInput = knownPicks.length > 0 || Boolean(prefs.rawInput.trim());
  const busy = Boolean(run && !run.done && !run.error);

  return (
    <div className="min-h-screen overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:px-8">
          <button type="button" onClick={() => setStep("meals")} aria-label="CleanCart home" className="shrink-0"><Logo /></button>
          <StepNav step={step} setStep={setStep} canSetup={hasInput} canCart={Boolean(run?.items)} />
          {options?.demoMode ? (
            <span className="hidden shrink-0 rounded-full bg-clay-soft px-3 py-1.5 text-xs font-semibold text-clay lg:inline" title="Add SERPAPI_KEY for live products">Demo data</span>
          ) : <span className="hidden w-[84px] lg:block" />}
        </div>
      </header>

      {step !== "cart" && run?.error && !run.items && (
        <p className="mx-auto mt-4 max-w-6xl rounded-2xl bg-red-50 px-4 py-3 text-red-800 sm:px-8">{run.error}</p>
      )}

      {step === "meals" && <MealsStep catalog={catalog} fit={fit} prefs={prefs} setPrefs={setPrefs} onNext={() => setStep("setup")} />}
      {step === "setup" && (
        <SetupStep options={options} catalog={catalog} prefs={prefs} setPrefs={setPrefs} busy={busy}
          onBack={() => setStep("meals")} onBuild={() => { buildList(); setStep("cart"); }} />
      )}
      {step === "cart" && (
        <>
          <ResultsView run={run} catalog={catalog} selections={selections} skipped={skipped} finding={finding}
            onChoose={choose} onQty={setQty} onSkip={skip} onUnskip={unskip} onFind={findAnother}
            onRestart={() => setStep("meals")}
            pantry={(run?.items || []).filter((it) => skipped[it.key] === "pantry").map((it) => it.name)}
            onClearPantry={() => {
              const keys = (run?.items || []).filter((it) => skipped[it.key] === "pantry").map((it) => it.key);
              keys.forEach((k) => unskip(k));
            }} />
          <CartBar cart={cart} cartItems={cartItems} missing={missing} busy={busy} retailerName={run?.meta?.retailer?.name || "Walmart"} />
        </>
      )}

      <div className="pb-32"><Disclaimer /></div>
    </div>
  );
}
