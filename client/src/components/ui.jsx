// Small shared pieces for the CleanCart look.

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
        <rect width="34" height="34" rx="10" fill="#2F6B4A" />
        <path d="M10 22c0-7 5-12 14-12-1 8-5 13-12 13" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M11 23l6-6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span className="hidden font-display text-2xl font-extrabold tracking-tight sm:inline">CleanCart</span>
    </span>
  );
}

export function Icon({ name, className = "h-5 w-5", strokeWidth = 2 }) {
  const paths = {
    check: <path d="M5 12l5 5L20 7" />,
    arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
    back: <path d="M19 12H5M11 6l-6 6 6 6" />,
    search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
    cart: <><path d="M3 4h2l2.4 11h11L21 8H6.2" /><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    x: <path d="M6 6l12 12M18 6L6 18" />,
    chevron: <path d="M9 6l6 6-6 6" />,
    pin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
    edit: <path d="M4 20h4L19 9l-4-4L4 16v4z" />,
    copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 012-2h8" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export function Stepper({ value, onChange, min = 1, max = 24, label = "servings", size = "md" }) {
  const btn = size === "sm" ? "h-10 w-10" : "h-11 w-11";
  return (
    <div className="inline-flex items-center rounded-2xl border border-line-strong bg-white" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label={`Fewer ${label}`} className={`${btn} grid place-items-center rounded-l-2xl text-ink active:bg-sand disabled:opacity-30`}
        disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}><Icon name="minus" className="h-4 w-4" strokeWidth={2.5} /></button>
      <span className="min-w-[3.5rem] text-center text-sm font-semibold tabular-nums">{value}{label ? ` ${label}` : ""}</span>
      <button type="button" aria-label={`More ${label}`} className={`${btn} grid place-items-center rounded-r-2xl text-ink active:bg-sand disabled:opacity-30`}
        disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}><Icon name="plus" className="h-4 w-4" strokeWidth={2.5} /></button>
    </div>
  );
}

export function Chip({ active, onClick, children, tone = "ink" }) {
  const on = tone === "clay" ? "border-clay-line bg-clay-soft text-clay" : "border-ink bg-ink text-white";
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold transition ${active ? on : "border-line-strong bg-white text-ink hover:border-ink/40"}`}>
      {children}
    </button>
  );
}

export function Card({ className = "", children, as: As = "section" }) {
  return <As className={`rounded-3xl bg-white p-5 shadow-[0_0_0_1px_var(--color-line)] sm:p-6 ${className}`}>{children}</As>;
}

/** The dark floating bar pinned to the bottom of each step. */
export function BottomBar({ children }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pb-safe sm:px-6">
      <div className="pointer-events-auto mx-auto flex max-w-6xl flex-wrap items-center gap-3 rounded-[22px] bg-ink p-3 text-white shadow-[0_16px_40px_rgba(28,43,34,0.35)] sm:gap-4 sm:p-3.5 sm:pl-5">
        {children}
      </div>
    </div>
  );
}

export function PrimaryButton({ children, className = "", ...props }) {
  return (
    <button type="button" {...props}
      className={`inline-flex min-h-13 items-center justify-center gap-2.5 whitespace-nowrap rounded-2xl bg-sun px-5 sm:px-6 text-[17px] font-bold text-ink transition hover:bg-sun-dark disabled:cursor-not-allowed disabled:opacity-40 ${className}`}>
      {children}
    </button>
  );
}

export function GhostButton({ children, className = "", ...props }) {
  return (
    <button type="button" {...props}
      className={`inline-flex min-h-13 items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-4 sm:px-5 font-semibold text-white ring-1 ring-white/25 ring-inset transition hover:bg-white/10 ${className}`}>
      {children}
    </button>
  );
}

export function Eyebrow({ children, className = "" }) {
  return <p className={`text-sm font-semibold uppercase tracking-[0.12em] ${className}`}>{children}</p>;
}
