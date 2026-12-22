import { Loader2 } from 'lucide-react'

export default function Spinner({ size = 16, className = '', label }) {
  return (
    <span className={`inline-flex items-center gap-2 text-fg-3 ${className}`} role="status">
      <Loader2 size={size} strokeWidth={1.75} className="animate-spin motion-reduce:animate-none" />
      {label && <span className="text-[13px]">{label}</span>}
    </span>
  )
}

export function PageLoader({ label = 'Loading…' }) {
  return (
    <div className="flex items-center justify-center py-24">
      <Spinner size={18} label={label} />
    </div>
  )
}
