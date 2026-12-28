import { Link } from 'react-router-dom'
import Logo from '../components/Logo'

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div
      className="min-h-screen flex flex-col bg-[#020202]"
      style={{
        backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.055) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      <header className="h-16 flex items-center px-6">
        <Link to="/" aria-label="RepoWatch home">
          <Logo />
        </Link>
      </header>
      <div className="flex-1 flex items-start sm:items-center justify-center px-4 pb-16 pt-6">
        <div className="w-full max-w-[380px] anim-rise">
          <h1 className="text-[24px] font-medium tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[13.5px] text-fg-2">{subtitle}</p>}
          <div className="mt-6 card p-6">{children}</div>
          {footer && <div className="mt-5 text-center text-[13px] text-fg-2">{footer}</div>}
        </div>
      </div>
    </div>
  )
}
