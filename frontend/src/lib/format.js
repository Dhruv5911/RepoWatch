export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info']
export const CATEGORIES = ['bug', 'security', 'performance', 'maintainability', 'testing', 'style']
export const SOURCES = ['ai', 'static', 'semgrep']
export const VERIFICATION = ['unverified', 'confirmed', 'false_positive', 'fixed']
export const AGENTS = [
  { id: 'bug', label: 'Bug detection', desc: 'Logic errors, null handling, edge cases, resource leaks' },
  { id: 'security', label: 'Security analysis', desc: 'Injection, secrets, auth flaws, unsafe deserialisation' },
  { id: 'tests', label: 'Test generation', desc: 'Unit tests for risky code paths (never executed)' },
  { id: 'explain', label: 'Code explanation', desc: 'Repository summary and architecture notes' },
]
export const ACTIVE_STATUSES = ['queued', 'fetching', 'analyzing']

export const SEVERITY_COLORS = {
  critical: '#f2555a',
  high: '#f08c3a',
  medium: '#e6c14a',
  low: '#4f9cf0',
  info: '#8a93a6',
}

export const CHART_COLORS = ['#F5BB6C', '#e5e7eb', '#4cc38a', '#e6c14a', '#f08c3a', '#8E8E93', '#4f9cf0', '#f2555a']

export const LANGUAGE_COLORS = {
  Python: '#3572A5',
  JavaScript: '#f1e05a',
  TypeScript: '#3178c6',
  Java: '#b07219',
  Go: '#00ADD8',
  Rust: '#dea584',
  Ruby: '#701516',
  PHP: '#4F5D95',
  C: '#555555',
  'C++': '#f34b7d',
  'C#': '#178600',
  HTML: '#e34c26',
  CSS: '#563d7c',
  Shell: '#89e051',
  Kotlin: '#A97BFF',
  Swift: '#F05138',
  Dockerfile: '#384d54',
  Vue: '#41b883',
}
export const langColor = (l, i = 0) => LANGUAGE_COLORS[l] || CHART_COLORS[i % CHART_COLORS.length]

export const VERIFICATION_LABELS = {
  unverified: 'Unverified',
  confirmed: 'Confirmed',
  false_positive: 'False positive',
  fixed: 'Fixed',
}

export const SOURCE_LABELS = { ai: 'AI agent', static: 'Static analysis', semgrep: 'Semgrep' }

export const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : '')

/** Parse ISO timestamps from FastAPI/SQLite as UTC when timezone offset is omitted. */
export function parseTimestamp(iso) {
  if (!iso) return null
  if (iso instanceof Date) return Number.isNaN(iso.getTime()) ? null : iso
  const s = String(iso).trim()
  if (!s) return null
  const normalized = s.includes('T') && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s) ? `${s}Z` : s
  const d = new Date(normalized)
  return Number.isNaN(d.getTime()) ? null : d
}

export function formatDate(iso, withTime = true) {
  const d = parseTimestamp(iso)
  if (!d) return '—'
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

export function timeAgo(iso) {
  const d = parseTimestamp(iso)
  if (!d) return '—'
  const s = Math.floor((Date.now() - d.getTime()) / 1000)
  if (Number.isNaN(s)) return '—'
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  return formatDate(iso, false)
}

export const formatScore = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(0))

export function scoreTone(n) {
  if (n === null || n === undefined) return 'text-fg-3'
  if (n >= 80) return 'text-ok'
  if (n >= 60) return 'text-sev-medium'
  return 'text-sev-critical'
}

export function formatBytes(n) {
  if (n === null || n === undefined) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export const formatDuration = (ms) => {
  if (ms === null || ms === undefined) return '—'
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(1)} s`
}

export const GITHUB_URL_RE =
  /^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}(?:\.git)?(?:\/(?:(?:tree|blob)\/[^?#]*)?)?(?:[?#].*)?$/

/** Download text/data as a file with deferred object URL cleanup (safe on Firefox/Safari). */
export function downloadBlob(content, filename, mime = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    document.body.removeChild(ta)
    return ok
  }
}
