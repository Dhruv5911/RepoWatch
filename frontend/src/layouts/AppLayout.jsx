import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Bot,
  CheckCircle2,
  Code2,
  FlaskConical,
  FolderGit2,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  X,
} from 'lucide-react'
import Logo, { LogoMark } from '../components/Logo'
import CommandPalette from '../components/CommandPalette'
import Spinner from '../components/Spinner'
import { useAuth } from '../context/AuthContext'
import { useHealth } from '../hooks/useAsync'
import { createDemoAnalysis } from '../api'
import { errorMessage } from '../api/client'

const RAIL_ITEMS = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/repositories', label: 'Repositories', icon: FolderGit2 },
  { to: '/app/analyze', label: 'New analysis', icon: Plus },
  { to: '/app/quick-scan', label: 'Quick scan', icon: Code2 },
  { to: '/app/reviews', label: 'Code reviews', icon: ListChecks },
  { to: '/app/security', label: 'Security reports', icon: ShieldAlert },
  { to: '/app/assistant', label: 'AI assistant', icon: Bot },
]

export function HealthPill() {
  const { user } = useAuth()
  const { health, error } = useHealth()
  if (error)
    return (
      <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-bad/30 bg-bad/10 text-[12px] text-[#ff9c9f]">
        <span className="size-1.5 rounded-full bg-bad" /> API unreachable
      </span>
    )
  if (!health) return null
  const aiReady = health.ai_enabled || user?.has_gemini_key
  return aiReady ? (
    <span
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-white/10 bg-[#0A0A0C] text-[12px] text-fg-2"
      title="Gemini agents are enabled"
    >
      <span className="size-1.5 rounded-full bg-accent" /> Gemini <span className="font-mono text-fg-3">{health.model}</span>
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-white/10 bg-[#0A0A0C] text-[12px] text-fg-2"
      title="No Gemini API key configured on the server — only real static analysis runs"
    >
      <span className="size-1.5 rounded-full bg-fg-3" /> Static-only mode
    </span>
  )
}

function MobileDrawer({ open, onClose }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div className="fixed inset-0 bg-black/75 anim-fade" onClick={onClose} />
      <aside className="fixed inset-y-0 left-0 w-64 bg-[#0A0A0C] border-r border-white/10 flex flex-col">
        <div className="h-16 flex items-center justify-between px-4 border-b border-white/[0.08]">
          <NavLink to="/app" onClick={onClose}>
            <Logo />
          </NavLink>
          <button
            type="button"
            className="grid place-items-center size-8 rounded-full border border-white/10 text-fg-2 hover:text-fg"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {RAIL_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 h-10 px-3 rounded-xl text-[13.5px] transition-colors duration-150 ${
                  isActive ? 'bg-accent text-[#020202] font-medium' : 'text-fg-2 hover:text-fg hover:bg-white/[0.05]'
                }`
              }
            >
              <Icon size={17} strokeWidth={1.6} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="p-3 border-t border-white/[0.08]">
          <NavLink
            to="/app/settings"
            onClick={onClose}
            className={({ isActive }) =>
              `flex items-center gap-3 h-10 px-3 rounded-xl text-[13.5px] transition-colors duration-150 ${
                isActive ? 'bg-accent text-[#020202] font-medium' : 'text-fg-2 hover:text-fg hover:bg-white/[0.05]'
              }`
            }
          >
            <SettingsIcon size={17} strokeWidth={1.6} />
            Settings
          </NavLink>
        </div>
      </aside>
    </div>
  )
}

function useClickOutside(ref, active, onOutside) {
  useEffect(() => {
    if (!active) return
    const handle = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onOutside()
    }
    const onKey = (e) => {
      if (e.key === 'Escape') onOutside()
    }
    document.addEventListener('mousedown', handle)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', handle)
      document.removeEventListener('keydown', onKey)
    }
  }, [ref, active, onOutside])
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const { health, error: healthError } = useHealth()
  const navigate = useNavigate()
  const location = useLocation()

  const [mobileOpen, setMobileOpen] = useState(false)
  const [railExpanded, setRailExpanded] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [searchText, setSearchText] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoError, setDemoError] = useState('')

  const createRef = useRef(null)
  const statusRef = useRef(null)
  const profileRef = useRef(null)

  useClickOutside(createRef, createOpen, () => setCreateOpen(false))
  useClickOutside(statusRef, statusOpen, () => setStatusOpen(false))
  useClickOutside(profileRef, profileOpen, () => setProfileOpen(false))

  useEffect(() => {
    setMobileOpen(false)
    setCreateOpen(false)
    setStatusOpen(false)
    setProfileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onLogout = async () => {
    setProfileOpen(false)
    await logout()
    navigate('/login')
  }

  const handleGlobalSearch = (e) => {
    e.preventDefault()
    const q = searchText.trim()
    if (!q) {
      setPaletteOpen(true)
      return
    }
    const target =
      q.toLowerCase().startsWith('cwe') || location.pathname.startsWith('/app/reviews')
        ? `/app/reviews?q=${encodeURIComponent(q)}`
        : `/app/repositories?q=${encodeURIComponent(q)}`
    navigate(target)
  }

  const handleStartDemo = async () => {
    setDemoBusy(true)
    setDemoError('')
    try {
      const a = await createDemoAnalysis()
      setCreateOpen(false)
      navigate(`/app/analyses/${a.id}`)
    } catch (e) {
      setDemoError(errorMessage(e, 'Could not start demo analysis'))
    } finally {
      setDemoBusy(false)
    }
  }

  const aiReady = Boolean(health?.ai_enabled || user?.has_gemini_key)
  const initials = (user?.name || user?.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  return (
    <div
      className="min-h-screen bg-[#020202] text-fg flex flex-col"
      style={{
        backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      <MobileDrawer open={mobileOpen} onClose={() => setMobileOpen(false)} />

      {/* Top Bar — pill search, + Create menu, status & circular profile ID */}
      <header className="sticky top-0 z-30 h-16 px-3 sm:px-5 flex items-center justify-between gap-3 bg-[#020202]/90 backdrop-blur-md border-b border-white/[0.06]">
        {/* Left: Menu toggle + Logo */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            className="lg:hidden grid place-items-center size-10 rounded-full hover:bg-white/[0.08] text-fg-2 hover:text-fg transition-colors"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={20} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="hidden lg:grid place-items-center size-10 rounded-full hover:bg-white/[0.08] text-fg-2 hover:text-fg transition-colors"
            onClick={() => setRailExpanded((v) => !v)}
            aria-label={railExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={railExpanded}
          >
            <Menu size={20} strokeWidth={1.7} />
          </button>

          <Link to="/app" className="flex items-center gap-2 pl-0.5 pr-2 py-1 rounded-xl hover:bg-white/[0.04] transition-colors">
            <span className="hidden sm:block">
              <Logo />
            </span>
            <span className="sm:hidden">
              <LogoMark size={24} />
            </span>
          </Link>
        </div>

        {/* Center: Prominent Pill Search Bar + Quick Scan Icon */}
        <div className="hidden md:flex flex-1 items-center justify-center gap-2.5 max-w-[600px] mx-2">
          <form
            onSubmit={handleGlobalSearch}
            className="flex-1 flex items-center h-10 rounded-full border border-white/[0.12] bg-[#0A0A0D] focus-within:border-accent/65 transition-colors overflow-hidden"
          >
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search repositories, issues, or CWEs…"
              aria-label="Search repositories, issues, or CWEs"
              className="flex-1 min-w-0 bg-transparent pl-4 pr-2 text-[13.5px] text-fg placeholder:text-fg-3 focus:outline-none"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                className="grid place-items-center size-7 mr-1 rounded-full text-fg-3 hover:text-fg hover:bg-white/[0.08] transition-colors"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden xl:inline-flex items-center mr-2 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[10.5px] font-mono text-fg-3 hover:text-fg-2 transition-colors"
              title="Open command palette"
            >
              ⌘K
            </button>
            <button
              type="submit"
              aria-label="Search"
              className="h-full px-4 bg-white/[0.07] hover:bg-white/[0.13] border-l border-white/[0.08] text-fg-2 hover:text-white transition-colors"
            >
              <Search size={17} strokeWidth={1.7} />
            </button>
          </form>

          <Link
            to="/app/quick-scan"
            title="Quick snippet scan"
            aria-label="Quick snippet scan"
            className="grid place-items-center size-10 shrink-0 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.08] text-fg-2 hover:text-accent transition-colors"
          >
            <Code2 size={17} strokeWidth={1.7} />
          </Link>
        </div>

        {/* Right: Mobile search, + Create pill, AI status dot, circular User ID avatar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="md:hidden grid place-items-center size-9 rounded-full hover:bg-white/[0.08] text-fg-2 hover:text-fg transition-colors"
            aria-label="Search and commands"
          >
            <Search size={18} strokeWidth={1.7} />
          </button>

          {/* + Create pill menu */}
          <div ref={createRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setDemoError('')
                setCreateOpen((v) => !v)
                setStatusOpen(false)
                setProfileOpen(false)
              }}
              aria-expanded={createOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white/[0.09] hover:bg-white/[0.15] border border-white/[0.1] text-[13px] font-medium text-white transition-colors"
            >
              <Plus size={16} strokeWidth={2} />
              <span className="hidden sm:inline">Create</span>
            </button>

            {createOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-60 rounded-2xl border border-white/[0.12] bg-[#121216]/98 backdrop-blur-xl p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.75)] anim-menu z-50"
              >
                <Link
                  to="/app/analyze"
                  role="menuitem"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] text-fg hover:bg-white/[0.07] transition-colors"
                >
                  <FolderGit2 size={16} className="text-accent shrink-0" />
                  <span>
                    <span className="block font-medium">New repo analysis</span>
                    <span className="block text-[11.5px] text-fg-3">Scan any GitHub URL</span>
                  </span>
                </Link>
                <Link
                  to="/app/quick-scan"
                  role="menuitem"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] text-fg hover:bg-white/[0.07] transition-colors"
                >
                  <Code2 size={16} className="text-accent shrink-0" />
                  <span>
                    <span className="block font-medium">Quick snippet scan</span>
                    <span className="block text-[11.5px] text-fg-3">Check pasted code instantly</span>
                  </span>
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleStartDemo}
                  disabled={demoBusy}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] text-left text-fg hover:bg-white/[0.07] transition-colors disabled:opacity-60"
                >
                  {demoBusy ? (
                    <Spinner size={16} />
                  ) : (
                    <FlaskConical size={16} className="text-sev-medium shrink-0" />
                  )}
                  <span>
                    <span className="block font-medium">{demoBusy ? 'Starting demo…' : 'Run demo analysis'}</span>
                    <span className="block text-[11.5px] text-fg-3">Sample vulnerable repo</span>
                  </span>
                </button>
                {demoError && (
                  <p className="px-3 py-1.5 text-[11.5px] text-[#ff9c9f]">{demoError}</p>
                )}
              </div>
            )}
          </div>

          {/* System / AI Status Icon */}
          <div ref={statusRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setStatusOpen((v) => !v)
                setCreateOpen(false)
                setProfileOpen(false)
              }}
              aria-label="System and AI status"
              aria-expanded={statusOpen}
              className="relative grid place-items-center size-9 rounded-full hover:bg-white/[0.08] text-fg-2 hover:text-white transition-colors"
            >
              <Activity size={18} strokeWidth={1.7} />
              <span
                aria-hidden="true"
                className={`absolute top-1.5 right-1.5 size-2 rounded-full ring-2 ring-[#020202] ${
                  healthError ? 'bg-bad' : aiReady ? 'bg-accent' : 'bg-fg-3'
                }`}
              />
            </button>

            {statusOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-white/[0.12] bg-[#121216]/98 backdrop-blur-xl p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.75)] anim-menu z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium text-fg">Engine status</span>
                  <span
                    className={`size-2 rounded-full ${
                      healthError ? 'bg-bad' : aiReady ? 'bg-ok' : 'bg-fg-3'
                    }`}
                  />
                </div>
                {healthError ? (
                  <p className="text-[12px] text-[#ff9c9f]">Backend API unreachable.</p>
                ) : (
                  <dl className="space-y-2 text-[12px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-fg-3">Mode</dt>
                      <dd className={aiReady ? 'text-accent font-medium' : 'text-fg-2'}>
                        {aiReady ? 'AI + static' : 'Static-only'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-fg-3">Model</dt>
                      <dd className="font-mono text-fg-2">{health?.model || '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-fg-3">Database</dt>
                      <dd className="text-fg-2 capitalize">{health?.database || '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-fg-3">Semgrep</dt>
                      <dd className="text-fg-2">{health?.semgrep_available ? 'Ready' : 'Unavailable'}</dd>
                    </div>
                  </dl>
                )}
                <Link
                  to="/app/settings"
                  className="btn btn-secondary btn-sm w-full rounded-full"
                >
                  Configure keys
                </Link>
              </div>
            )}
          </div>

          {/* Circular User ID Avatar Popover */}
          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((v) => !v)
                setCreateOpen(false)
                setStatusOpen(false)
              }}
              aria-label="Account menu"
              aria-expanded={profileOpen}
              className="grid place-items-center size-9 rounded-full bg-accent/20 border border-accent/45 text-accent text-[13px] font-semibold hover:bg-accent/30 transition-colors"
            >
              {initials}
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-white/[0.12] bg-[#121216]/98 backdrop-blur-xl shadow-[0_18px_48px_rgba(0,0,0,0.75)] anim-menu z-50 overflow-hidden">
                <div className="p-3.5 flex items-center gap-3 border-b border-white/[0.08]">
                  <span className="grid place-items-center size-10 shrink-0 rounded-full bg-accent/20 border border-accent/45 text-accent text-[14px] font-semibold">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-fg truncate">
                      {user?.name || 'Developer'}
                    </div>
                    <div className="text-[12px] text-fg-3 truncate">{user?.email || ''}</div>
                  </div>
                </div>

                <div className="px-3.5 py-2.5 space-y-1.5 border-b border-white/[0.08] text-[12px]">
                  <div className="flex items-center justify-between text-fg-2">
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound size={12} className="text-fg-3" /> GitHub PAT
                    </span>
                    <span className={user?.has_github_token ? 'text-ok inline-flex items-center gap-1' : 'text-fg-3'}>
                      {user?.has_github_token && <CheckCircle2 size={11} />}
                      {user?.has_github_token ? 'Connected' : 'Not set'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-fg-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Bot size={12} className="text-fg-3" /> Gemini key
                    </span>
                    <span className={user?.has_gemini_key || health?.ai_enabled ? 'text-ok inline-flex items-center gap-1' : 'text-fg-3'}>
                      {(user?.has_gemini_key || health?.ai_enabled) && <CheckCircle2 size={11} />}
                      {user?.has_gemini_key ? 'Personal' : health?.ai_enabled ? 'Server' : 'Not set'}
                    </span>
                  </div>
                </div>

                <div className="p-1.5 space-y-0.5">
                  <Link
                    to="/app/settings"
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] text-fg-2 hover:text-fg hover:bg-white/[0.07] transition-colors"
                  >
                    <SettingsIcon size={15} /> Settings
                  </Link>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] text-fg-2 hover:text-[#ff9c9f] hover:bg-bad/10 transition-colors"
                  >
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 flex">
        {/* Desktop Collapsible Sidebar Rail */}
        <aside
          className={`hidden lg:flex lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] flex-col justify-between shrink-0 py-3 transition-[width] duration-200 z-20 ${
            railExpanded ? 'w-[216px] px-3' : 'w-[72px] items-center px-2'
          }`}
        >
          <nav className="flex flex-col gap-1 w-full">
            {RAIL_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={railExpanded ? undefined : label}
                aria-label={label}
                className={({ isActive }) =>
                  `group relative flex items-center rounded-xl transition-colors duration-150 ${
                    railExpanded
                      ? 'h-10 px-3 gap-3 text-[13px]'
                      : 'flex-col justify-center py-2.5 gap-1 text-[10px]'
                  } ${
                    isActive
                      ? 'bg-white/[0.11] text-white font-medium'
                      : 'text-fg-3 hover:text-white hover:bg-white/[0.06]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      size={railExpanded ? 17 : 19}
                      strokeWidth={isActive ? 1.9 : 1.5}
                      className={isActive ? 'text-accent shrink-0' : 'shrink-0'}
                    />
                    <span className={railExpanded ? 'truncate' : 'truncate max-w-[60px] leading-none'}>
                      {railExpanded ? label : label.split(' ')[0]}
                    </span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="pt-2 border-t border-white/[0.07] w-full">
            <NavLink
              to="/app/settings"
              title={railExpanded ? undefined : 'Settings'}
              aria-label="Settings"
              className={({ isActive }) =>
                `flex items-center rounded-xl transition-colors duration-150 ${
                  railExpanded
                    ? 'h-10 px-3 gap-3 text-[13px]'
                    : 'flex-col justify-center py-2.5 gap-1 text-[10px]'
                } ${
                  isActive
                    ? 'bg-white/[0.11] text-white font-medium'
                    : 'text-fg-3 hover:text-white hover:bg-white/[0.06]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <SettingsIcon
                    size={railExpanded ? 17 : 19}
                    strokeWidth={isActive ? 1.9 : 1.5}
                    className={isActive ? 'text-accent shrink-0' : 'shrink-0'}
                  />
                  <span className={railExpanded ? 'truncate' : 'leading-none'}>Settings</span>
                </>
              )}
            </NavLink>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-7 py-5">
            <Outlet />
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  )
}
