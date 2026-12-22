import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bot,
  FolderGit2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Plus,
  Settings as SettingsIcon,
  ShieldAlert,
  X,
} from 'lucide-react'
import Logo from '../components/Logo'
import { useAuth } from '../context/AuthContext'
import { useHealth } from '../hooks/useAsync'

const NAV = [
  {
    section: 'Workspace',
    items: [
      { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/app/repositories', label: 'Repositories', icon: FolderGit2 },
      { to: '/app/analyze', label: 'New analysis', icon: Plus },
    ],
  },
  {
    section: 'Findings',
    items: [
      { to: '/app/reviews', label: 'Code reviews', icon: ListChecks },
      { to: '/app/security', label: 'Security reports', icon: ShieldAlert },
      { to: '/app/assistant', label: 'AI assistant', icon: Bot },
    ],
  },
]

export function HealthPill() {
  const { health, error } = useHealth()
  if (error)
    return (
      <span className="inline-flex items-center gap-1.5 h-6 px-2 rounded-md border border-bad/30 bg-bad/10 text-[12px] text-[#ff9c9f]">
        <span className="size-1.5 rounded-full bg-bad" /> API unreachable
      </span>
    )
  if (!health) return null
  return health.ai_enabled ? (
    <span
      className="inline-flex items-center gap-1.5 h-6 px-2 rounded-md border border-line bg-ink-800 text-[12px] text-fg-2"
      title="Gemini agents are enabled"
    >
      <span className="size-1.5 rounded-full bg-ai" /> AI: Gemini <span className="font-mono text-fg-3">{health.model}</span>
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-1.5 h-6 px-2 rounded-md border border-line bg-ink-800 text-[12px] text-fg-2"
      title="No Gemini API key configured on the server — only real static analysis runs"
    >
      <span className="size-1.5 rounded-full bg-fg-3" /> Static-only mode (no Gemini key)
    </span>
  )
}

function SidebarContent({ onNavigate }) {
  return (
    <div className="flex h-full flex-col">
      <div className="h-14 flex items-center px-4 border-b border-line shrink-0">
        <NavLink to="/app" onClick={onNavigate}>
          <Logo />
        </NavLink>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-2">
        {NAV.map((group) => (
          <div key={group.section}>
            <div className="px-2 pt-5 pb-2 text-[12px] text-fg-3">{group.section}</div>
            <div className="flex flex-col gap-0.5">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `group flex items-center gap-2.5 h-8 px-2 rounded-md text-[13.5px] transition-colors duration-150 ${
                      isActive ? 'bg-ink-700 text-fg' : 'text-fg-2 hover:text-fg hover:bg-ink-700/50'
                    }`
                  }
                  style={({ isActive }) => (isActive ? { boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)' } : undefined)}
                >
                  {({ isActive }) => (
                    <>
                      <Icon size={16} strokeWidth={1.5} className={isActive ? 'text-accent' : 'text-fg-3 group-hover:text-fg-2'} />
                      {label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="px-3 py-3 border-t border-line">
        <NavLink
          to="/app/settings"
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-2.5 h-8 px-2 rounded-md text-[13.5px] transition-colors duration-150 ${
              isActive ? 'bg-ink-700 text-fg' : 'text-fg-2 hover:text-fg hover:bg-ink-700/50'
            }`
          }
        >
          <SettingsIcon size={16} strokeWidth={1.5} className="text-fg-3" />
          Settings
        </NavLink>
      </div>
    </div>
  )
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => setMobileOpen(false), [location.pathname])

  const onLogout = async () => {
    setLoggingOut(true)
    await logout()
    navigate('/login', { replace: true })
  }

  const initials = (user?.name || user?.email || '?')
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <div className="min-h-screen flex bg-ink-900">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 bg-ink-950 border-r border-line fixed inset-y-0 left-0 z-30">
        <SidebarContent />
      </aside>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/60 anim-fade" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 h-full bg-ink-950 border-r border-line anim-rise">
            <button
              className="absolute right-2 top-3 btn btn-ghost btn-sm px-2"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            >
              <X size={16} />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 lg:pl-60 flex flex-col">
        <header className="sticky top-0 z-20 h-14 flex items-center gap-3 px-4 sm:px-6 border-b border-line bg-ink-900/90 backdrop-blur">
          <button className="lg:hidden btn btn-ghost btn-sm px-2" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu size={18} />
          </button>
          <div className="hidden sm:block">
            <HealthPill />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden md:flex flex-col items-end leading-tight">
              <span className="text-[13px] text-fg">{user?.name}</span>
              <span className="text-[11.5px] text-fg-3">{user?.email}</span>
            </div>
            <div className="size-8 rounded-full bg-ink-700 border border-line grid place-items-center text-[12px] font-medium text-fg-2">
              {initials}
            </div>
            <button className="btn btn-ghost btn-sm" onClick={onLogout} disabled={loggingOut} title="Log out">
              <LogOut size={15} strokeWidth={1.5} />
              <span className="hidden sm:inline">{loggingOut ? 'Logging out…' : 'Log out'}</span>
            </button>
          </div>
        </header>
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
