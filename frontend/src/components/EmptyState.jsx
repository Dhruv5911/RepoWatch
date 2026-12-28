export default function EmptyState({ icon: Icon, title, description, children, className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center px-6 py-16 ${className}`}>
      {Icon && (
        <div className="mb-4 grid place-items-center size-10 rounded-lg bg-ink-700 border border-line text-fg-2">
          <Icon size={18} strokeWidth={1.5} />
        </div>
      )}
      <h3 className="text-[15px] font-medium">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-[13px] text-fg-2 leading-5">{description}</p>}
      {children && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{children}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="card border-bad/30 bg-bad/5 px-5 py-4 flex items-start justify-between gap-4" role="alert">
      <div>
        <div className="text-[13px] font-medium text-[#ff8a8d]">Could not load data</div>
        <div className="mt-1 text-[13px] text-fg-2">{message}</div>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  )
}

export function InlineError({ message }) {
  if (!message) return null
  return (
    <div className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-[13px] text-[#ff9c9f]" role="alert">
      {message}
    </div>
  )
}
