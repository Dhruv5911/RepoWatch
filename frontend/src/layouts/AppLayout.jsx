import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  Bot,
  Code2,
  FolderGit2,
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
import { useAuth } from '../context/AuthContext'
import { useHealth } from '../hooks/useAsync'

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
              <Icon size={16} strokeWidth={1.6} />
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
            <SettingsIcon size={16} strokeWidth={1.6} />
            Settings
          </NavLink>
        </div>
      </aside>
    </div>
  )
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    setMobileOpen(false)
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
    await logout()
    navigate('/login')
  }

  const activeItem =
    RAIL_ITEMS.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to))) ||
    (location.pathname.startsWith('/app/settings') ? { label: 'Settings' } : { label: 'Analysis' })

  const initials = (user?.name || user?.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  return (
    <div
      className="min-h-screen bg-[#020202] text-fg flex flex-col"
      style={{
        backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.055) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      <MobileDrawer open={mobileOpen} onClose={() => setMobileOpen(false)} />

      {/* Floating Top Bar */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 flex items-center justify-between gap-3 bg-[#020202]/80 backdrop-blur-md border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            className="lg:hidden grid place-items-center size-9 rounded-xl border border-white/10 bg-[#0A0A0C] text-fg-2 hover:text-fg"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={17} />
          </button>

          <Link
            to="/"
            title="RepoWatch Home"
            className="grid place-items-center size-9 rounded-xl border border-white/10 bg-[#0A0A0C] hover:border-white/20 transition-colors"
          >
            <LogoMark size={20} />
          </Link>

          <span className="hidden sm:inline-flex items-center gap-2 h-8 px-3.5 rounded-full bg-accent text-[#020202] text-[12.5px] font-medium">
            {activeItem.label}
            <span className="size-1.5 rounded-full bg-[#020202]/70" />
          </span>

          <nav className="hidden md:flex items-center gap-1.5 ml-1">
            <NavLink
              to="/app/repositories"
              className={({ isActive }) =>
                `h-8 px-3 rounded-full inline-flex items-center text-[12.5px] border transition-colors ${
                  isActive
                    ? 'border-white/20 bg-white/10 text-white'
                    : 'border-white/[0.08] bg-[#0A0A0C] text-fg-2 hover:text-white'
                }`
              }
            >
              Repositories
            </NavLink>
            <NavLink
              to="/app/reviews"
              className={({ isActive }) =>
                `h-8 px-3 rounded-full inline-flex items-center text-[12.5px] border transition-colors ${
                  isActive
                    ? 'border-white/20 bg-white/10 text-white'
                    : 'border-white/[0.08] bg-[#0A0A0C] text-fg-2 hover:text-white'
                }`
              }
            >
              Reviews
            </NavLink>
            <NavLink
              to="/app/security"
              className={({ isActive }) =>
                `h-8 px-3 rounded-full inline-flex items-center text-[12.5px] border transition-colors ${
                  isActive
                    ? 'border-white/20 bg-white/10 text-white'
                    : 'border-white/[0.08] bg-[#0A0A0C] text-fg-2 hover:text-white'
                }`
              }
            >
              Security
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden md:inline-flex items-center gap-2 h-8 px-3 rounded-full border border-white/10 bg-[#0A0A0C] hover:border-white/20 text-[12px] text-fg-3 hover:text-fg-2 transition-colors"
            aria-label="Open command palette"
          >
            <Search size={13} />
            <span>Search…</span>
            <kbd className="ml-1 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[10.5px] font-mono text-fg-2">
              ⌘K
            </kbd>
          </button>

          <div className="hidden sm:block">
            <HealthPill />
          </div>

          <Link
            to="/app/analyze"
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-white text-[#020202] text-[12.5px] font-medium hover:bg-[#e9e9ec] transition-colors"
          >
            New analysis <ArrowUpRight size={14} strokeWidth={1.75} />
          </Link>

          <div className="flex items-center gap-2 h-8 pl-1.5 pr-2.5 rounded-full border border-white/10 bg-[#0A0A0C]">
            <span className="size-6 rounded-full bg-accent/15 border border-accent/40 text-accent text-[11px] font-medium grid place-items-center">
              {initials}
            </span>
            <span className="hidden sm:inline text-[12.5px] text-fg-2 max-w-[120px] truncate">
              {user?.name || user?.email}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="text-fg-3 hover:text-fg transition-colors ml-0.5"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={14} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex">
        {/* Left Compact Icon Rail (Desktop) */}
        <aside className="hidden lg:flex lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] flex-col justify-between w-[68px] shrink-0 py-4 items-center z-20">
          <div className="flex flex-col items-center gap-2 p-1.5 rounded-2xl border border-white/[0.08] bg-[#0A0A0C]/90 backdrop-blur-xl">
            {RAIL_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                aria-label={label}
                className={({ isActive }) =>
                  `group relative grid place-items-center size-10 rounded-xl macos-dock-item ${
                    isActive
                      ? 'bg-accent text-[#020202]'
                      : 'text-fg-3 hover:text-fg hover:bg-white/[0.07]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        className="absolute -left-2.5 top-2 bottom-2 w-[3px] rounded-full bg-accent"
                        aria-hidden="true"
                      />
                    )}
                    <Icon size={17} strokeWidth={1.6} />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-[-4px] group-hover:translate-x-0 transition-[opacity,transform] duration-200 absolute left-12 z-40 whitespace-nowrap rounded-lg border border-white/12 bg-[#101012]/95 backdrop-blur-xl px-2.5 py-1 text-[12px] font-medium text-white shadow-lg"
                    >
                      {label}
                    </span>
                  </>
                )}
              </NavLink>
            ))}
          </div>

          <div className="flex flex-col items-center gap-2 p-1.5 rounded-2xl border border-white/[0.08] bg-[#0A0A0C]/90 backdrop-blur-xl">
            <NavLink
              to="/app/settings"
              aria-label="Settings"
              className={({ isActive }) =>
                `group relative grid place-items-center size-10 rounded-xl macos-dock-item ${
                  isActive ? 'bg-accent text-[#020202]' : 'text-fg-3 hover:text-fg hover:bg-white/[0.07]'
                }`
              }
            >
              <SettingsIcon size={17} strokeWidth={1.6} />
              <span
                aria-hidden="true"
                className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-[-4px] group-hover:translate-x-0 transition-[opacity,transform] duration-200 absolute left-12 z-40 whitespace-nowrap rounded-lg border border-white/12 bg-[#101012]/95 backdrop-blur-xl px-2.5 py-1 text-[12px] font-medium text-white shadow-lg"
              >
                Settings
              </span>
            </NavLink>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:pr-8 py-6">
            <Outlet />
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  )
}
