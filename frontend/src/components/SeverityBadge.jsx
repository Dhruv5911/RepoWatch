import { SEVERITY_COLORS, capitalize } from '../lib/format'

export default function SeverityBadge({ severity, className = '' }) {
  const color = SEVERITY_COLORS[severity] || SEVERITY_COLORS.info
  return (
    <span
      className={`tag ${className}`}
      style={{ color, borderColor: `${color}40`, backgroundColor: `${color}14` }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      {capitalize(severity)}
    </span>
  )
}

export function SeverityDot({ severity }) {
  const color = SEVERITY_COLORS[severity] || SEVERITY_COLORS.info
  return <span className="inline-block size-2 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
}
