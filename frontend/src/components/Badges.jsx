import { Bot, Cpu, FlaskConical, ShieldCheck } from 'lucide-react'
import { SOURCE_LABELS, VERIFICATION_LABELS, capitalize } from '../lib/format'

export function ModeBadge({ mode }) {
  if (mode === 'demo')
    return (
      <span className="tag border-sev-medium/35 bg-sev-medium/10 text-sev-medium">
        <FlaskConical size={11} /> Demo
      </span>
    )
  if (mode === 'static_only')
    return (
      <span className="tag border-line-2 bg-ink-700 text-fg-2">
        <Cpu size={11} /> Static only
      </span>
    )
  return (
    <span className="tag border-ai/35 bg-ai-soft text-ai">
      <Bot size={11} strokeWidth={1.5} /> AI + static
    </span>
  )
}

const STATUS_STYLES = {
  queued: 'border-line-2 bg-ink-700 text-fg-2',
  fetching: 'border-accent/35 bg-accent-soft text-accent',
  analyzing: 'border-accent/35 bg-accent-soft text-accent',
  completed: 'border-ok/30 bg-ok/10 text-ok',
  failed: 'border-bad/35 bg-bad/10 text-[#ff8a8d]',
  skipped: 'border-line-2 bg-ink-700 text-fg-3',
  running: 'border-accent/35 bg-accent-soft text-accent',
  pending: 'border-line-2 bg-ink-700 text-fg-2',
  approved: 'border-ok/30 bg-ok/10 text-ok',
  rejected: 'border-bad/35 bg-bad/10 text-[#ff8a8d]',
}

export function StatusBadge({ status }) {
  return <span className={`tag ${STATUS_STYLES[status] || STATUS_STYLES.queued}`}>{capitalize(status)}</span>
}

const VERIFY_STYLES = {
  unverified: 'border-line-2 bg-ink-700 text-fg-3',
  confirmed: 'border-sev-high/35 bg-sev-high/10 text-sev-high',
  false_positive: 'border-line-2 bg-ink-700 text-fg-2 line-through decoration-fg-3/60',
  fixed: 'border-ok/30 bg-ok/10 text-ok',
}

export function VerificationBadge({ status }) {
  return <span className={`tag ${VERIFY_STYLES[status] || VERIFY_STYLES.unverified}`}>{VERIFICATION_LABELS[status] || status}</span>
}

export function SourceBadge({ source, agent }) {
  const isAi = source === 'ai'
  const Icon = isAi ? Bot : ShieldCheck
  return (
    <span className={`tag ${isAi ? 'border-ai/35 bg-ai-soft text-ai' : 'border-line-2 bg-ink-700 text-fg-2'}`}>
      <Icon size={11} />
      {SOURCE_LABELS[source] || source}
      {agent && isAi ? ` · ${agent}` : ''}
    </span>
  )
}

export function CategoryTag({ category }) {
  return <span className="tag border-line bg-ink-700/70 text-fg-2">{capitalize(category)}</span>
}

export function Tag({ children, className = '' }) {
  return <span className={`tag border-line bg-ink-700/70 text-fg-2 ${className}`}>{children}</span>
}
