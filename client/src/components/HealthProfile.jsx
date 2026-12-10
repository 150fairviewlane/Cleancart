function Tile({ on, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`flex min-h-14 items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-[15px] leading-tight font-semibold transition ${
        on ? "bg-leaf text-white" : "bg-cream text-ink ring-1 ring-line ring-inset hover:ring-leaf/40"}`}>
      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md ${on ? "bg-white text-leaf" : "bg-white ring-1 ring-line-strong"}`} aria-hidden>
        {on && <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"><path d="M5 12l5 5L20 7" /></svg>}
      </span>
      {children}
    </button>
  );
}

function Pill({ on, onClick, children, tone }) {
  const active = tone === "clay" ? "border-clay-line bg-clay-soft text-clay" : "border-leaf bg-leaf-soft text-leaf-dark";
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`min-h-11 rounded-full border px-4 text-[15px] font-semibold transition ${on ? active : "border-line-strong bg-white text-ink hover:border-ink/40"}`}>
      {children}
    </button>
  );
}

const H = ({ children }) => <h3 className="mb-2.5 text-[13px] font-semibold uppercase tracking-[0.1em] text-muted">{children}</h3>;

export default function HealthProfile({ options, prefs, toggle }) {
  const conditions = options?.conditions || [];
  const groups = [...new Set(conditions.map((c) => c.group))];
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g}>
          <H>{g}</H>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {conditions.filter((c) => c.group === g).map((c) => (
              <Tile key={c.key} on={prefs.conditions.includes(c.key)} onClick={() => toggle("conditions", c.key)}>{c.label}</Tile>
            ))}
          </div>
        </div>
      ))}
      <div>
        <H>Avoid these allergens</H>
        <div className="flex flex-wrap gap-2">
          {(options?.allergens || []).map((a) => (
            <Pill key={a.key} tone="clay" on={prefs.allergens.includes(a.key)} onClick={() => toggle("allergens", a.key)}>{a.label}</Pill>
          ))}
        </div>
      </div>
      <div>
        <H>Diet</H>
        <div className="flex flex-wrap gap-2">
          {(options?.diets || []).map((d) => (
            <Pill key={d.key} on={prefs.diets.includes(d.key)} onClick={() => toggle("diets", d.key)}>{d.label}</Pill>
          ))}
        </div>
      </div>
    </div>
  );
}
