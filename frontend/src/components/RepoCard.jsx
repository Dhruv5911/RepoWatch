import { useEffect, useRef, useState } from 'react'
import {
  Bot,
  ExternalLink,
  FlaskConical,
  GitBranch,
  MoreVertical,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { ModeBadge, StatusBadge } from './Badges'
import { formatScore, langColor, scoreTone, timeAgo } from '../lib/format'

function repoInitials(name = '') {
  const leaf = name.includes('/') ? name.split('/').pop() : name
  const parts = leaf.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'RW'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

function scoreBarColor(score) {
  if (score === null || score === undefined) return 'rgba(255,255,255,0.18)'
  if (score >= 80) return '#4cc38a'
  if (score >= 60) return '#e6c14a'
  return '#f2555a'
}

/**
 * Visual 16:9 repository preview card with circular monogram avatar,
 * live quality score thumbnail box, metadata line, and overflow menu.
 */
export default function RepoCard({ repo, onOpen, onReanalyze, onAskAi, onDelete }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const last = repo.last_analysis
  const accentHex = langColor(repo.primary_language)
  const score = last?.quality_score
  const hasScore = score !== null && score !== undefined
  const isActive = last && ['queued', 'fetching', 'analyzing'].includes(last.status)
  const runCount = repo.analysis_count ?? 0

  return (
    <article
      className="group relative flex flex-col p-2.5 -m-2.5 rounded-2xl border border-transparent hover:border-white/[0.1] hover:bg-white/[0.04] repo-box-frame cursor-pointer"
      onClick={() => onOpen?.(repo)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen?.(repo)
        }
      }}
    >
      {/* Top 16:9 Visual Preview Box */}
      <div
        className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-white/[0.09] bg-[#0B0B0E] p-4 flex flex-col justify-between"
        style={{
          backgroundImage: `radial-gradient(circle at 12% 10%, ${accentHex}24 0%, transparent 58%), radial-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)`,
          backgroundSize: '100% 100%, 18px 18px',
        }}
      >
        {/* Top badges row */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {last && <ModeBadge mode={last.mode} />}
            {repo.is_demo && !last && (
              <span className="tag border-sev-medium/35 bg-sev-medium/10 text-sev-medium">
                <FlaskConical size={11} /> Demo
              </span>
            )}
          </div>
          {last && <StatusBadge status={last.status} />}
        </div>

        {/* Center score / status hero */}
        <div className="my-auto py-1">
          {hasScore ? (
            <div className="space-y-2.5">
              <div className="flex items-baseline gap-1.5">
                <span className={`text-[40px] leading-none font-semibold tabular-nums tracking-tight ${scoreTone(score)}`}>
                  {formatScore(score)}
                </span>
                <span className="text-[13px] font-mono text-fg-3">/ 100</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${Math.max(4, Math.min(100, Number(score)))}%`,
                    backgroundColor: scoreBarColor(score),
                  }}
                />
              </div>
            </div>
          ) : isActive ? (
            <div className="space-y-2">
              <div className="text-[16px] font-medium text-fg capitalize">{last.status}…</div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300"
                  style={{ width: `${Math.max(6, last.progress ?? 10)}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="text-[15px] font-medium text-fg-2">
              {last?.status === 'failed' ? 'Last analysis failed' : 'Ready to analyse'}
            </div>
          )}
        </div>

        {/* Bottom branch + issue count pill */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-fg-2 min-w-0 truncate">
            <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: accentHex }} />
            <GitBranch size={11} className="text-fg-3 shrink-0" />
            <span className="truncate">{last?.branch || 'main'}</span>
          </span>

          <span className="shrink-0 rounded-md border border-white/10 bg-black/80 backdrop-blur-sm px-2 py-0.5 font-mono text-[11px] tabular-nums text-fg">
            {isActive
              ? `${last.progress ?? 0}%`
              : last?.status === 'completed'
                ? `${last.total_issues ?? 0} ${last.total_issues === 1 ? 'issue' : 'issues'}`
                : 'No scans'}
          </span>
        </div>
      </div>

      {/* Bottom Metadata Row (Avatar + Title/Subtext + ⋮ Menu) */}
      <div className="mt-3 flex items-start gap-3 px-0.5">
        <span
          className="size-9 rounded-full shrink-0 grid place-items-center text-[11.5px] font-semibold border"
          style={{
            backgroundColor: `${accentHex}1F`,
            borderColor: `${accentHex}45`,
            color: '#FFFFFF',
          }}
          aria-hidden="true"
        >
          {repoInitials(repo.repository_name)}
        </span>

        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-medium text-fg leading-5 truncate group-hover:text-white">
            {repo.repository_name}
          </h3>
          <p className="mt-0.5 text-[12.5px] text-fg-3 truncate">
            {repo.primary_language || 'Multi-lang'} · {runCount} {runCount === 1 ? 'analysis' : 'analyses'} ·{' '}
            {last ? timeAgo(last.created_at) : timeAgo(repo.created_at)}
          </p>
        </div>

        {/* Overflow ⋮ action menu */}
        <div
          ref={menuRef}
          className="relative shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label={`Actions for ${repo.repository_name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="grid place-items-center size-8 -mr-1.5 rounded-full text-fg-3 hover:text-white hover:bg-white/[0.1] transition-colors"
          >
            <MoreVertical size={16} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 bottom-9 w-48 rounded-xl border border-white/[0.12] bg-[#121216]/98 backdrop-blur-xl p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.8)] anim-menu z-40"
            >
              {!repo.is_demo && repo.github_url && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onReanalyze?.(repo)
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] text-fg-2 hover:text-white hover:bg-white/[0.08] transition-colors"
                >
                  <RefreshCw size={14} /> Re-analyse
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onAskAi?.(repo)
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] text-fg-2 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <Bot size={14} className="text-accent" /> Ask AI assistant
              </button>
              {!repo.is_demo && repo.github_url && (
                <a
                  href={repo.github_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] text-fg-2 hover:text-white hover:bg-white/[0.08] transition-colors"
                >
                  <ExternalLink size={14} /> Open on GitHub
                </a>
              )}
              <div className="my-1 border-t border-white/[0.08]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onDelete?.(repo)
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] text-[#ff8a8d] hover:bg-bad/15 transition-colors"
              >
                <Trash2 size={14} /> Delete repository
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
