import AnimatedNumber from './AnimatedNumber'

export default function StatCard({ label, value, hint, title, icon: Icon, valueClass = '', decimals = 0 }) {
  return (
    <div
      className="card p-5 flex flex-col justify-between min-h-[112px] transition-colors duration-150 hover:border-line-2"
      title={title}
    >
      <div className="flex items-center justify-between text-fg-3">
        <span className="text-[13px] text-fg-2">{label}</span>
        {Icon && <Icon size={16} strokeWidth={1.5} aria-hidden="true" />}
      </div>
      <div className="mt-3">
        <div className={`text-[28px] leading-none font-medium tabular-nums tracking-tight ${valueClass}`}>
          <AnimatedNumber value={value} decimals={decimals} />
        </div>
        {hint && <div className="mt-2 text-[12px] text-fg-3">{hint}</div>}
      </div>
    </div>
  )
}
