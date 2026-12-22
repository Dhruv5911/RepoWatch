export default function Tabs({ tabs, active, onChange, className = '' }) {
  return (
    <div className={`flex items-center gap-1 border-b border-line overflow-x-auto ${className}`} role="tablist">
      {tabs.map((t) => {
        const on = t.id === active
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            className={`relative h-10 px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 ${
              on ? 'text-fg' : 'text-fg-3 hover:text-fg-2'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {t.label}
              {t.count !== undefined && t.count !== null && (
                <span className="tabular-nums text-[11px] px-1.5 rounded bg-ink-700 text-fg-2">{t.count}</span>
              )}
            </span>
            {on && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
          </button>
        )
      })}
    </div>
  )
}
