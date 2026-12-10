function CheckList({ items, selected, onToggle }) {
  return (
    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-1">
      {items.map((x) => (
        <label key={x.key} className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-emerald-700" checked={selected.includes(x.key)} onChange={() => onToggle(x.key)} />
          {x.label}
        </label>
      ))}
    </div>
  );
}

export default function HealthProfile({ options, prefs, toggle }) {
  const conditions = options?.conditions || [];
  const groups = [...new Set(conditions.map((c) => c.group))];
  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-sky-50 p-2 text-xs text-sky-900">
        Saved only in this browser. Picks are adjusted with general guidelines, not medical advice. Check with your
        doctor or dietitian.
      </p>
      {groups.map((g) => (
        <div key={g}>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">{g}</h4>
          <CheckList items={conditions.filter((c) => c.group === g)} selected={prefs.conditions} onToggle={(k) => toggle("conditions", k)} />
        </div>
      ))}
      <div>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">Avoid these allergens</h4>
        <CheckList items={options?.allergens || []} selected={prefs.allergens} onToggle={(k) => toggle("allergens", k)} />
      </div>
      <div>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">Diet</h4>
        <CheckList items={options?.diets || []} selected={prefs.diets} onToggle={(k) => toggle("diets", k)} />
      </div>
    </div>
  );
}
