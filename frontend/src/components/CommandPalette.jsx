import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  Bot,
  Code2,
  FlaskConical,
  FolderGit2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldAlert,
} from 'lucide-react'
import { createDemoAnalysis, listRepositories } from '../api'
import { errorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { lockBodyScroll, unlockBodyScroll } from './Modal'

const NAV_COMMANDS = [
  { id: 'nav-overview', group: 'Navigate', label: 'Overview', hint: 'Dashboard & analytics', icon: LayoutDashboard, to: '/app' },
  { id: 'nav-repos', group: 'Navigate', label: 'Repositories', hint: 'Connected GitHub repos', icon: FolderGit2, to: '/app/repositories' },
  { id: 'nav-analyze', group: 'Navigate', label: 'New analysis', hint: 'Inspect a GitHub repo', icon: Plus, to: '/app/analyze' },
  { id: 'nav-quickscan', group: 'Navigate', label: 'Quick scan', hint: 'Scan a pasted code snippet', icon: Code2, to: '/app/quick-scan' },
  { id: 'nav-reviews', group: 'Navigate', label: 'Code reviews', hint: 'Cross-repo issue explorer', icon: ListChecks, to: '/app/reviews' },
  { id: 'nav-security', group: 'Navigate', label: 'Security reports', hint: 'Vulnerabilities & CWEs', icon: ShieldAlert, to: '/app/security' },
  { id: 'nav-assistant', group: 'Navigate', label: 'AI assistant', hint: 'Repo-aware RAG chat', icon: Bot, to: '/app/assistant' },
  { id: 'nav-settings', group: 'Navigate', label: 'Settings', hint: 'GitHub PAT & Gemini key', icon: Settings, to: '/app/settings' },
]

export default function CommandPalette({ open, onClose }) {
  const navigate = useNavigate()
  const { logout } = useAuth()
  const inputRef = useRef(null)
  const [query, setQuery] = useState('')
  const [repos, setRepos] = useState([])
  const [activeIdx, setActiveIdx] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    lockBodyScroll()
    setQuery('')
    setActiveIdx(0)
    setError('')
    const timer = setTimeout(() => inputRef.current?.focus(), 10)
    listRepositories()
      .then((list) => {
        if (!cancelled) setRepos(Array.isArray(list) ? list : [])
      })
      .catch(() => {
        if (!cancelled) setRepos([])
      })
    return () => {
      cancelled = true
      clearTimeout(timer)
      unlockBodyScroll()
    }
  }, [open])

  const allItems = useMemo(() => {
    const actions = [
      {
        id: 'act-demo',
        group: 'Actions',
        label: 'Run bundled demo analysis',
        hint: 'Analyse sample repo locally',
        icon: FlaskConical,
        action: async () => {
          setBusy(true)
          setError('')
          try {
            const a = await createDemoAnalysis()
            onClose()
            navigate(`/app/analyses/${a.id}`)
          } catch (e) {
            setError(errorMessage(e, 'Could not start demo analysis'))
          } finally {
            setBusy(false)
          }
        },
      },
      {
        id: 'act-logout',
        group: 'Actions',
        label: 'Sign out',
        hint: 'End current session',
        icon: LogOut,
        action: async () => {
          onClose()
          await logout()
          navigate('/login')
        },
      },
    ]

    const repoItems = repos.map((r) => ({
      id: `repo-${r.id}`,
      group: 'Repositories',
      label: r.repository_name,
      hint: r.last_analysis ? `Open #${r.last_analysis.id} · ${r.last_analysis.status}` : 'Inspect repository',
      icon: FolderGit2,
      to: r.last_analysis
        ? `/app/analyses/${r.last_analysis.id}`
        : `/app/analyze?url=${encodeURIComponent(r.github_url)}`,
    }))

    const combined = [...NAV_COMMANDS, ...actions, ...repoItems]
    const q = query.trim().toLowerCase()
    if (!q) return combined
    return combined.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint?.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    )
  }, [repos, query, logout, navigate, onClose])

  useEffect(() => {
    setActiveIdx(0)
    setError('')
  }, [query])

  const stateRef = useRef({ allItems, activeIdx, busy, query, onClose, navigate })
  stateRef.current = { allItems, activeIdx, busy, query, onClose, navigate }

  const runItem = (item) => {
    if (!item || stateRef.current.busy) return
    if (item.action) {
      item.action()
    } else if (item.to) {
      stateRef.current.onClose()
      stateRef.current.navigate(item.to)
    }
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      const { allItems: items, activeIdx: idx, query: currentQuery, onClose: close } = stateRef.current
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (currentQuery) {
          setQuery('')
        } else {
          close()
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0))
      } else if (e.key === 'Enter' && items[idx]) {
        e.preventDefault()
        runItem(items[idx])
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  if (!open) return null

  const grouped = []
  for (const item of allItems) {
    let g = grouped.find((x) => x.group === item.group)
    if (!g) {
      g = { group: item.group, items: [] }
      grouped.push(g)
    }
    g.items.push({ ...item, flatIndex: allItems.indexOf(item) })
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-md anim-fade" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="relative w-full max-w-xl rounded-2xl border border-white/[0.14] bg-[#101012]/92 backdrop-blur-2xl shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden anim-spotlight"
      >
        <div className="flex items-center gap-3 px-4 h-14 border-b border-white/[0.08]">
          <Search size={17} strokeWidth={1.6} className="text-fg-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, repositories, or actions…"
            className="flex-1 bg-transparent text-[14.5px] text-white placeholder:text-fg-3 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[10.5px] font-mono text-fg-2">
            ESC
          </kbd>
        </div>

        {error && (
          <div className="px-4 py-2 border-b border-bad/25 bg-bad/10 text-[12.5px] text-[#ff9c9f]">
            {error}
          </div>
        )}

        <div className="max-h-[340px] overflow-y-auto p-2 space-y-2">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-fg-3">No matching commands or repositories</div>
          ) : (
            grouped.map((g) => (
              <div key={g.group}>
                <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-fg-3">{g.group}</div>
                <div className="space-y-0.5">
                  {g.items.map((item) => {
                    const Icon = item.icon
                    const active = item.flatIndex === activeIdx
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIdx(item.flatIndex)}
                        onClick={() => runItem(item)}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-xl text-left transition-colors duration-100 ${
                          active ? 'bg-accent/15 text-accent' : 'text-fg-2 hover:bg-white/[0.05]'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon size={16} strokeWidth={1.6} className={active ? 'text-accent' : 'text-fg-3'} />
                          <span className="min-w-0">
                            <span className={`block text-[13.5px] truncate ${active ? 'font-medium text-accent' : 'text-fg'}`}>
                              {item.label}
                            </span>
                            {item.hint && (
                              <span className="block text-[11.5px] text-fg-3 truncate">{item.hint}</span>
                            )}
                          </span>
                        </span>
                        {active && <ArrowUpRight size={14} className="text-accent shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between px-4 h-9 border-t border-white/[0.08] bg-[#0A0A0C]/80 text-[11px] text-fg-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px]">↑↓</kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px]">↵</kbd>
              Open
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px]">ESC</kbd>
              Close
            </span>
          </div>
          {busy && <span className="text-accent">Launching…</span>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
