import { useMemo, useState } from "react";
import MealGrid, { MealPhoto } from "./MealPicker.jsx";
import { BottomBar, Eyebrow, Icon, PrimaryButton } from "./ui.jsx";

const EXTRA_EXAMPLE = "e.g. Shrimp Scampi, bananas, vanilla ice cream, potato chips";
const HERO_SLUGS = ["house-beef-stew", "house-baked-salmon", "house-chicken-alfredo"];

export default function MealsStep({ catalog, fit, prefs, setPrefs, onNext }) {
  const [q, setQ] = useState("");
  const [typing, setTyping] = useState(Boolean(prefs.rawInput));
  const picks = prefs.meals || [];
  const setPicks = (fn) => setPrefs((p) => ({ ...p, meals: typeof fn === "function" ? fn(p.meals || []) : fn }));
  const meals = catalog?.meals || [];
  const bySlug = useMemo(() => new Map(meals.map((m) => [m.slug, m])), [meals]);
  const picked = picks.map((p) => bySlug.get(p.slug)).filter(Boolean);
  const extraLines = prefs.rawInput.split(/[\n,]/).filter((s) => s.trim()).length;
  const hero = HERO_SLUGS.map((s) => bySlug.get(s)).find((m) => m?.image_url) || meals.find((m) => m.image_url);
  const ready = picked.length > 0 || prefs.rawInput.trim();

  return (
    <>
      <section className="relative overflow-hidden bg-ink text-white">
        {hero && <img src={hero.image_url} alt="" className="absolute inset-0 h-full w-full object-cover object-[center_60%]" />}
        <div className="hero-shade absolute inset-0" />
        <div className="relative mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 sm:px-8 sm:py-12 lg:py-16">
          <Eyebrow className="text-[#CFE6D6]">Step 1 of 3 · Pick your meals</Eyebrow>
          <h1 className="max-w-2xl font-display text-[40px] leading-[1.02] font-extrabold tracking-tight sm:text-6xl">What's for dinner this week?</h1>
          <p className="max-w-xl text-lg leading-relaxed text-white/90 sm:text-[19px]">
            Tap the meals you want. We'll find the cleanest version of every ingredient at your Walmart and fill one cart for you.
          </p>
          <label className="mt-2 flex min-h-14 max-w-lg items-center gap-3 rounded-2xl bg-white px-4 text-muted shadow-lg">
            <Icon name="search" className="h-5 w-5 shrink-0" />
            <span className="sr-only">Search meals</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search meals or ingredients, like salmon"
              className="min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-muted/80" />
          </label>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-8 px-4 pt-7 pb-40 sm:px-8">
        {meals.length > 0 || !catalog ? (
          <MealGrid catalog={catalog} fit={fit} picks={picks} setPicks={setPicks} q={q} />
        ) : null}

        <section className="rounded-3xl bg-white p-5 shadow-[0_0_0_1px_var(--color-line)] sm:p-6">
          {typing || meals.length === 0 ? (
            <label className="block">
              <span className="font-display text-xl font-semibold">Anything else?</span>
              <span className="mt-1 block text-[15px] text-muted">Type meals that aren't pictured, or single grocery items. One per line or separated by commas.</span>
              <textarea rows={3} value={prefs.rawInput} onChange={(e) => setPrefs((p) => ({ ...p, rawInput: e.target.value }))}
                placeholder={EXTRA_EXAMPLE} autoFocus={typing && !prefs.rawInput}
                className="mt-3 w-full rounded-2xl border border-line-strong bg-cream/50 px-4 py-3 text-[17px] outline-none focus:border-leaf focus:ring-4 focus:ring-leaf/15" />
            </label>
          ) : (
            <button type="button" onClick={() => setTyping(true)} className="flex min-h-11 w-full items-center gap-4 text-left">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-leaf-soft text-leaf"><Icon name="edit" /></span>
              <span className="flex-1">
                <span className="block font-display text-xl font-semibold">Not in the list?</span>
                <span className="block text-[15px] text-muted">Type any meal or grocery item, like bananas or Shrimp Scampi.</span>
              </span>
              <Icon name="chevron" className="h-5 w-5 text-muted" />
            </button>
          )}
        </section>
      </main>

      <BottomBar>
        {picked.length > 0 && (
          <div className="flex pl-1">
            {picked.slice(0, 4).map((m) => (
              <MealPhoto key={m.slug} meal={m} compact className="-mr-3 h-12 w-12 rounded-full border-[3px] border-ink" />
            ))}
          </div>
        )}
        <div className="min-w-0 flex-1 pl-2">
          <p className="truncate text-[17px] font-bold">
            {picked.length ? `${picked.length} ${picked.length === 1 ? "meal" : "meals"} picked` : "No meals picked yet"}
            {extraLines > 0 && <span className="font-medium text-white/70"> + {extraLines} typed</span>}
          </p>
          <p className="truncate text-sm text-[#B9CDBF]">{ready ? "Set servings on the next step" : "Tap a photo to add it"}</p>
        </div>
        <PrimaryButton onClick={onNext} disabled={!ready} className="w-full sm:w-auto">
          Next: store &amp; health <Icon name="arrow" strokeWidth={2.4} />
        </PrimaryButton>
      </BottomBar>
    </>
  );
}
