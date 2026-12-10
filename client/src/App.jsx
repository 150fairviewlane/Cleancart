import { useEffect, useMemo, useRef, useState } from "react";
import { getJson, postJson, streamBuildList } from "./api.js";
import { useLocalStorage } from "./useLocalStorage.js";
import InputPanel from "./components/InputPanel.jsx";
import ResultsView from "./components/ResultsView.jsx";
import CartBar from "./components/CartBar.jsx";
import Disclaimer from "./components/Disclaimer.jsx";

// Every product id shown for an item, so "Find another" never repeats one.
const shownIds = (r) => [r.pick, ...(r.backups || []), ...(r.alternatives || [])].filter(Boolean).map((c) => c.item_id);

export default function App() {
  const [options, setOptions] = useState(null);
  const [prefs, setPrefs] = useLocalStorage("cleancart.prefs", {
    retailer: "walmart", zipCode: "", storeId: "", rawInput: "", meals: [], budget: 70,
    bans: null, allergens: [], diets: [], conditions: [],
  });
  const [run, setRun] = useState(null); // { items, results, meta, done, error }
  const [selections, setSelections] = useState({}); // key -> { card, qty }
  const [skipped, setSkipped] = useState({}); // key -> true when the user skips an item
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
        if (ev.type === "items") setRun((r) => ({ ...r, items: ev.items, pantry: ev.pantry_staples_assumed, parser: ev.parser, meals: ev.meals || [] }));
        if (ev.type === "item_result") {
          setRun((r) => ({ ...r, results: { ...r.results, [ev.key]: { ...ev, seen: shownIds(ev) } } }));
          if (ev.pick) setSelections((s) => ({ ...s, [ev.key]: { card: ev.pick, qty: null } }));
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
      .map((it) => ({ item: it, card: selections[it.key].card, qty: selections[it.key].qty ?? it.pack_count }));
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
  const skip = (key) => {
    setSelections((s) => { const n = { ...s }; delete n[key]; return n; });
    setSkipped((s) => ({ ...s, [key]: true }));
  };
  const unskip = (key) => {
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
        item: { key, name: item.name, search_query: item.search_query, kind: item.kind },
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

  return (
    <div className="min-h-screen pb-36">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div>
            <h1 className="text-2xl font-bold text-emerald-800">CleanCart</h1>
            <p className="text-sm text-stone-500">Your meal plan, filtered for clean ingredients, in one cart.</p>
          </div>
          {options?.demoMode && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">Demo data: add SERPAPI_KEY for live products</span>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[380px_1fr]">
        <InputPanel options={options} prefs={prefs} setPrefs={setPrefs} onBuild={buildList} busy={run && !run.done && !run.error}
          catalog={catalog} fit={fit} />
        <ResultsView run={run} selections={selections} skipped={skipped} finding={finding}
          onChoose={choose} onQty={setQty} onSkip={skip} onUnskip={unskip} onFind={findAnother} />
      </main>

      <Disclaimer />
      <CartBar cart={cart} cartItems={cartItems} missing={missing} retailerName={run?.meta?.retailer?.name || "Walmart"} />
    </div>
  );
}
