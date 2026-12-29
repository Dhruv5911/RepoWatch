import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  Bug,
  Check,
  FileCode2,
  FileSearch,
  FileText,
  FlaskConical,
  FolderClosed,
  GitBranch,
  Github,
  Link2,
  MessageSquareCode,
  MoreHorizontal,
  Plus,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'

/*
 * Landing page modelled on a quiet, near-black developer-tool layout:
 * one warm amber accent (#F5BB6C) reserved for live/AI states and diffs,
 * white pill CTAs, hairline structure, and one hero visual.
 */

const AMBER = '#F5BB6C'

function PillLink({ to, children, className = '' }) {
  return (
    <Link
      to={to}
      className={`inline-flex items-center gap-2 h-10 px-5 rounded-full bg-white text-[#020202] text-[14px] font-medium
        transition-[background-color,transform] duration-150 hover:bg-[#e9e9ec] active:scale-[0.98] ${className}`}
    >
      {children}
      <ArrowUpRight size={16} strokeWidth={1.75} />
    </Link>
  )
}

/* ---------- Hero: agent activity card ---------- */

function Spinner() {
  return (
    <span
      className="block size-[18px] rounded-full border-2 border-white/10 motion-safe:animate-spin"
      style={{ borderTopColor: AMBER, borderRightColor: AMBER }}
      aria-label="In progress"
    />
  )
}

function DoneMark() {
  return (
    <span className="grid place-items-center size-[18px] rounded-full border border-white/40 text-white/80">
      <Check size={11} strokeWidth={2} />
    </span>
  )
}

const ACTIVITY = [
  { icon: FileSearch, label: 'Reading repository context', state: 'done' },
  { icon: Bug, label: 'Bug detection agent', state: 'done' },
  { icon: ShieldAlert, label: 'Security analysis agent', state: 'running' },
]

function AgentActivityCard() {
  return (
    <div className="w-full max-w-[340px] rounded-2xl border border-white/[0.12] bg-[#101012]/85 backdrop-blur-md">
      <div className="flex items-center justify-between px-5 h-12">
        <span className="inline-flex items-center gap-2.5 text-[13px] text-white/90">
          <span className="size-1.5 rounded-full" style={{ backgroundColor: AMBER }} />
          Agent activity
        </span>
        <MoreHorizontal size={16} strokeWidth={1.5} className="text-white/50" />
      </div>
      <ul>
        {ACTIVITY.map(({ icon: Icon, label, state }) => (
          <li key={label} className="flex items-center gap-3 px-5 h-12 border-t border-white/[0.08] text-[13px] text-white/80">
            <Icon size={16} strokeWidth={1.5} className="text-white/60 shrink-0" />
            <span className="flex-1">{label}</span>
            {state === 'done' ? <DoneMark /> : <Spinner />}
          </li>
        ))}
        <li
          className="flex items-center gap-3 px-5 h-12 border-t border-white/[0.08] text-[13px]"
          style={{ color: AMBER }}
        >
          <Send size={16} strokeWidth={1.5} className="shrink-0" />
          <span className="flex-1">Ready for your review</span>
          <ArrowRight size={16} strokeWidth={1.5} />
        </li>
      </ul>
    </div>
  )
}

/* ---------- Workflow: IDE-style preview ---------- */

const TREE = [
  { depth: 0, kind: 'dir', name: 'app' },
  { depth: 1, kind: 'file', name: 'auth.py', active: true },
  { depth: 1, kind: 'file', name: 'orders.py' },
  { depth: 0, kind: 'dir', name: 'frontend' },
  { depth: 1, kind: 'file', name: 'cart.js' },
  { depth: 0, kind: 'file', name: 'requirements.txt' },
]

const DIFF = [
  { n: 12, t: 'def authenticate_user(db_path, email, password):' },
  { n: 13, t: '    conn = sqlite3.connect(db_path)' },
  { n: 14, t: '    cur = conn.cursor()' },
  { n: 15, t: '    query = f"SELECT id FROM users WHERE email = \'{email}\'"', op: '-' },
  { n: 16, t: '    cur.execute(query)', op: '-' },
  { n: 15, t: '    cur.execute(', op: '+' },
  { n: 16, t: '        "SELECT id FROM users WHERE email = ?", (email,)', op: '+' },
  { n: 17, t: '    )', op: '+' },
  { n: 18, t: '    row = cur.fetchone()' },
  { n: 19, t: '    return row' },
]

const PANES = [
  {
    tab: 'Context',
    title: 'Repository indexed',
    body: 'Three source files were fetched read-only, chunked, and indexed so agents and the assistant see only what is relevant.',
    checks: ['Skip binaries and secrets', 'Chunk files for retrieval'],
  },
  {
    tab: 'Finding',
    title: 'SQL injection in login query',
    body: 'The email value is formatted straight into the query string, so a crafted input can change what the query does.',
    checks: ['Locate query construction', 'Map to CWE-89'],
  },
  {
    tab: 'Patch',
    title: 'Use a parameterised query',
    body: 'Pass the email as a bound parameter. Behaviour is unchanged for valid input and injection is no longer possible.',
    checks: ['Proposed diff ready', 'Waiting for your approval'],
  },
]

function IdePreview({ step }) {
  const pane = PANES[step]
  const showDiff = step === 2
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0A0A0C] overflow-hidden">
      <div className="grid grid-cols-1 md:grid-cols-[180px_1fr_240px] min-h-[360px]">
        {/* File tree */}
        <div className="hidden md:block border-r border-white/[0.08]">
          <div className="flex items-center justify-between px-4 h-11 border-b border-white/[0.08] text-[12px] text-white/70">
            RepoWatch
            <Search size={14} strokeWidth={1.5} className="text-white/40" />
          </div>
          <ul className="py-2 font-mono text-[12px]">
            {TREE.map((f) => (
              <li
                key={f.name}
                className={`flex items-center gap-2 h-7 pr-3 ${f.active ? 'bg-white/[0.06] text-white' : 'text-white/55'}`}
                style={{ paddingLeft: 16 + f.depth * 16 }}
              >
                {f.kind === 'dir' ? (
                  <FolderClosed size={13} strokeWidth={1.5} className="text-white/40" />
                ) : (
                  <FileCode2 size={13} strokeWidth={1.5} className="text-white/40" />
                )}
                {f.name}
              </li>
            ))}
          </ul>
        </div>

        {/* Code */}
        <div className="min-w-0 border-r border-white/[0.08]">
          <div className="flex items-center h-11 border-b border-white/[0.08] text-[12px]">
            <span className="flex items-center gap-2 h-full px-4 border-r border-white/[0.08] text-white/85 font-mono">
              auth.py <X size={12} strokeWidth={1.5} className="text-white/40" />
            </span>
            <span className="px-4 text-white/40">
              <Plus size={13} strokeWidth={1.5} />
            </span>
          </div>
          <pre className="py-3 overflow-x-auto font-mono text-[12px] leading-[22px]">
            {DIFF.filter((l) => (showDiff ? true : l.op !== '+')).map((l, i) => {
              const added = showDiff && l.op === '+'
              const removed = showDiff && l.op === '-'
              const flagged = !showDiff && l.op === '-' && step === 1
              return (
                <div
                  key={i}
                  className="flex px-3 mx-2 rounded-[6px] transition-colors duration-200"
                  style={{
                    backgroundColor: added
                      ? 'rgba(245,187,108,0.10)'
                      : flagged
                        ? 'rgba(242,85,90,0.10)'
                        : 'transparent',
                  }}
                >
                  <span className="w-7 shrink-0 text-right pr-3 text-white/25 select-none tabular-nums">{l.n}</span>
                  <span className="w-4 shrink-0 select-none" style={{ color: added ? AMBER : 'rgba(255,255,255,0.3)' }}>
                    {added ? '+' : removed ? '-' : ''}
                  </span>
                  <span
                    className={removed ? 'text-white/30 line-through decoration-white/20' : added ? 'text-[#f7d3a1]' : 'text-white/75'}
                  >
                    {l.t}
                  </span>
                </div>
              )
            })}
          </pre>
        </div>

        {/* Side panel */}
        <div className="border-t md:border-t-0 border-white/[0.08]">
          <div className="flex items-end gap-6 px-5 h-11 border-b border-white/[0.08] text-[12px]">
            {PANES.map((p, i) => (
              <span
                key={p.tab}
                className={`pb-3 -mb-px border-b ${i === step ? 'text-white' : 'text-white/40 border-transparent'}`}
                style={i === step ? { borderColor: AMBER } : undefined}
              >
                {p.tab}
              </span>
            ))}
          </div>
          <div key={step} className="px-5 py-5 anim-fade">
            <h4 className="text-[14px] font-medium text-white">{pane.title}</h4>
            <p className="mt-2 text-[12.5px] leading-[1.5] text-[#8E8E93]">{pane.body}</p>
            <ul className="mt-6 space-y-3">
              {pane.checks.map((c) => (
                <li key={c} className="flex items-center gap-3 text-[12.5px] text-white/80">
                  <DoneMark />
                  {c}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 h-16 border-t border-white/[0.08]">
        <span className="inline-flex items-center gap-3 text-[13px] text-white/70">
          <Link2 size={16} strokeWidth={1.5} className="text-white/50" />
          1 file changed
          <span className="font-mono tabular-nums" style={{ color: AMBER }}>+3</span>
          <span className="font-mono tabular-nums text-white/40">-2</span>
        </span>
        <span className="inline-flex items-center gap-2 h-9 px-4 rounded-full bg-white text-[#020202] text-[13px] font-medium">
          Review patch <ArrowUpRight size={15} strokeWidth={1.75} />
        </span>
      </div>
    </div>
  )
}

const STEPS = [
  {
    n: '01',
    title: 'Scope the repository',
    desc: 'Paste a GitHub URL, pick a branch, and analyse the whole repository or only the files you select.',
  },
  {
    n: '02',
    title: 'Let four agents look',
    desc: 'Static analysis and Gemini agents check for bugs, security risks, missing tests and hard-to-read code.',
  },
  {
    n: '03',
    title: 'Review every patch',
    desc: 'Confirm, dismiss or copy each fix as a unified diff. RepoWatch never writes to your repository.',
  },
]

/* ---------- Agents ---------- */

const AGENTS = [
  { icon: Bug, title: 'Bug detection', desc: 'Logic errors, unsafe None handling, unreachable code and resource leaks, each with file and line.' },
  { icon: ShieldAlert, title: 'Security analysis', desc: 'Injection, hard-coded secrets, unsafe deserialisation and weak auth, ranked by severity with a CWE.' },
  { icon: FlaskConical, title: 'Test generation', desc: 'Unit tests and edge cases for risky paths, in the right framework. Drafts only, never executed.' },
  { icon: FileText, title: 'Code explanation', desc: 'Why a finding matters, how the code works, and a refactor you can paste in.' },
]

const PLATFORM = [
  { icon: GitBranch, title: 'Public and private repos', desc: 'Branch and file selection, with your GitHub token encrypted at rest.' },
  { icon: MessageSquareCode, title: 'Repository-aware assistant', desc: 'Answers grounded in retrieved code chunks and findings, not the whole repo.' },
  { icon: UserCheck, title: 'You approve every change', desc: 'Findings stay unverified until a reviewer confirms them. Export to SARIF for CI.' },
]

/* ---------- Page ---------- */

export default function Landing() {
  const { isAuthenticated } = useAuth()
  const [step, setStep] = useState(2)
  const [scrollP, setScrollP] = useState(0)
  const heroRef = useRef(null)
  const startTo = isAuthenticated ? '/app/analyze' : '/register'

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setScrollP(1)
      return
    }
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const el = heroRef.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        // Progress 0 at hero rest -> 1 as hero scrolls upward past viewport top
        const raw = Math.min(1, Math.max(0, -rect.top / 420))
        setScrollP(raw)
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  return (
    <div className="min-h-screen bg-[#020202] text-white antialiased">
      {/* Navigation */}
      <header className="mx-auto max-w-[1200px] px-6 sm:px-10 h-20 flex items-center justify-between">
        <Link to="/" className="text-[20px] font-medium tracking-[-0.02em]">
          RepoWatch
        </Link>
        <nav className="hidden md:flex items-center gap-10 text-[14px] text-white/60">
          <a href="#workflow" className="hover:text-white transition-colors duration-150">How it works</a>
          <a href="#agents" className="hover:text-white transition-colors duration-150">Agents</a>
          <a href="#platform" className="hover:text-white transition-colors duration-150">Platform</a>
        </nav>
        <div className="flex items-center gap-5">
          {!isAuthenticated && (
            <Link to="/login" className="hidden sm:inline text-[14px] text-white/60 hover:text-white transition-colors duration-150">
              Sign in
            </Link>
          )}
          <PillLink to={isAuthenticated ? '/app' : '/register'}>
            {isAuthenticated ? 'Open workspace' : 'Start reviewing'}
          </PillLink>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-[1200px] px-6 sm:px-10">
          <div className="pt-12 sm:pt-16 text-center anim-rise">
            <p className="text-[13px] text-[#8E8E93]">AI code review for GitHub repositories</p>
            <h1 className="mt-5 text-[40px] sm:text-[60px] leading-[1.06] font-medium tracking-[-0.03em]">
              Review every repository
              <br />
              <span className="text-[#8E8E93]">before it ships</span>
            </h1>
          </div>

          <div ref={heroRef} className="relative mt-8 lg:mt-0 lg:h-[600px] overflow-hidden">
            {/* Scene: sentinel parts open on scroll as the IDE workspace emerges */}
            <div className="relative lg:absolute lg:inset-0 flex justify-center pointer-events-none">
              <div
                className="relative w-full max-w-[1100px] h-[320px] sm:h-[460px] lg:h-full"
                style={{
                  WebkitMaskImage:
                    'radial-gradient(ellipse 60% 80% at 50% 40%, #000 55%, transparent 100%)',
                  maskImage: 'radial-gradient(ellipse 60% 80% at 50% 40%, #000 55%, transparent 100%)',
                }}
              >
                {/* Warm amber core reveal inside the sentinel */}
                <div
                  className="hidden lg:block absolute inset-0"
                  style={{
                    opacity: Math.min(0.65, scrollP * 1.4),
                    background:
                      'radial-gradient(circle at 50% 42%, rgba(245,187,108,0.22) 0%, rgba(245,187,108,0.04) 36%, transparent 65%)',
                  }}
                />
                {/* Left half */}
                <img
                  src="/hero-sentinel.jpg"
                  alt="A black sentinel figure with a glowing amber visor, watching over code"
                  className="absolute inset-0 w-full h-full object-cover object-top select-none will-change-transform"
                  style={{
                    clipPath: 'inset(0 50% 0 0)',
                    transform: `translate3d(${-scrollP * 84}px, 0, 0) scale(${1 + scrollP * 0.16})`,
                    opacity: 1 - scrollP * 0.9,
                  }}
                  draggable="false"
                />
                {/* Right half */}
                <img
                  src="/hero-sentinel.jpg"
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover object-top select-none will-change-transform"
                  style={{
                    clipPath: 'inset(0 0 0 50%)',
                    transform: `translate3d(${scrollP * 84}px, 0, 0) scale(${1 + scrollP * 0.16})`,
                    opacity: 1 - scrollP * 0.9,
                  }}
                  draggable="false"
                />
              </div>
            </div>

            {/* Left copy */}
            <div className="relative lg:absolute lg:left-0 lg:top-[150px] max-w-[300px] mt-6 lg:mt-0 anim-rise">
              <h2 className="text-[22px] font-medium tracking-[-0.02em]">Four agents, one review</h2>
              <p className="mt-3 text-[14px] leading-[1.5] text-[#8E8E93]">
                Bugs, security risks, missing tests and hard-to-read code, found and explained, with fixes as diffs you
                approve.
              </p>
              <PillLink to={startTo} className="mt-7">
                {isAuthenticated ? 'Analyse a repository' : 'Try RepoWatch free'}
              </PillLink>
            </div>

            {/* Right card */}
            <div className="relative lg:absolute lg:right-0 lg:top-[90px] mt-8 lg:mt-0 flex lg:block justify-center anim-rise">
              <AgentActivityCard />
            </div>
          </div>

          {/* Works with */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 py-7 border-y border-white/[0.08]">
            <span className="text-[15px] text-white/80">Works where your code lives</span>
            <div className="flex flex-wrap items-center gap-x-12 gap-y-3 text-[14px] text-white/60">
              <span className="inline-flex items-center gap-2.5">
                <Github size={20} strokeWidth={1.5} /> GitHub
              </span>
              <span className="inline-flex items-center gap-2.5">
                <FileCode2 size={20} strokeWidth={1.5} /> Python
              </span>
              <span className="inline-flex items-center gap-2.5">
                <FileCode2 size={20} strokeWidth={1.5} /> TypeScript
              </span>
              <span className="inline-flex items-center gap-2.5">
                <ShieldAlert size={20} strokeWidth={1.5} /> Semgrep
              </span>
            </div>
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="mx-auto max-w-[1200px] px-6 sm:px-10 pt-16 pb-24 scroll-mt-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <h2 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.025em] leading-[1.15]">
              From repository to a fix you can review
            </h2>
            <p className="text-[14px] text-[#8E8E93]">Agents propose. You decide.</p>
          </div>

          <div
            className="mt-10 grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-10 items-start will-change-transform"
            style={{
              transform: `translate3d(0, ${(1 - scrollP) * 20}px, 0) scale(${0.94 + scrollP * 0.06})`,
              opacity: 0.72 + scrollP * 0.28,
            }}
          >
            <IdePreview step={step} />

            <div>
              <ul>
                {STEPS.map((s, i) => {
                  const active = i === step
                  return (
                    <li key={s.n} className="border-b border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => setStep(i)}
                        className="w-full flex items-start gap-5 py-6 text-left group"
                        aria-pressed={active}
                      >
                        <span
                          className={`grid place-items-center size-11 shrink-0 rounded-full border text-[13px] tabular-nums transition-colors duration-150 ${
                            active ? 'border-white text-white' : 'border-white/25 text-white/50 group-hover:border-white/50'
                          }`}
                        >
                          {s.n}
                        </span>
                        <span>
                          <span
                            className={`block text-[18px] font-medium tracking-[-0.01em] transition-colors duration-150 ${
                              active ? 'text-white' : 'text-white/60 group-hover:text-white/80'
                            }`}
                          >
                            {s.title}
                          </span>
                          <span className="mt-1.5 block text-[13px] leading-[1.5] text-[#8E8E93]">{s.desc}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <Link
                to={startTo}
                className="mt-6 inline-flex items-center gap-3 text-[14px] text-white/80 hover:text-white transition-colors duration-150"
              >
                Run the demo analysis <ArrowUpRight size={16} strokeWidth={1.5} />
              </Link>
            </div>
          </div>
        </section>

        {/* Agents */}
        <section id="agents" className="border-t border-white/[0.08] scroll-mt-8">
          <div className="mx-auto max-w-[1200px] px-6 sm:px-10 py-24">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <h2 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.025em] leading-[1.15]">
                Four agents, each with one job
              </h2>
              <p className="text-[14px] text-[#8E8E93]">Orchestrated in parallel with LangGraph</p>
            </div>
            <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-white/[0.08]">
              {AGENTS.map(({ icon: Icon, title, desc }, i) => (
                <div
                  key={title}
                  className={`py-8 lg:px-6 ${i > 0 ? 'lg:border-l' : 'lg:pl-0'} border-b lg:border-b-0 border-white/[0.08]`}
                >
                  <Icon size={18} strokeWidth={1.5} className="text-white/60" />
                  <h3 className="mt-6 text-[17px] font-medium tracking-[-0.01em]">{title}</h3>
                  <p className="mt-2 text-[13px] leading-[1.55] text-[#8E8E93]">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Platform */}
        <section id="platform" className="border-t border-white/[0.08] scroll-mt-8">
          <div className="mx-auto max-w-[1200px] px-6 sm:px-10 py-24 grid grid-cols-1 lg:grid-cols-[1fr_1.6fr] gap-12">
            <h2 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.025em] leading-[1.15]">
              Built to be trusted
              <br />
              <span className="text-[#8E8E93]">with your code</span>
            </h2>
            <ul>
              {PLATFORM.map(({ icon: Icon, title, desc }) => (
                <li key={title} className="flex items-start gap-5 py-6 border-b border-white/[0.08] first:pt-0">
                  <Icon size={18} strokeWidth={1.5} className="mt-0.5 text-white/60 shrink-0" />
                  <div>
                    <h3 className="text-[17px] font-medium tracking-[-0.01em]">{title}</h3>
                    <p className="mt-1.5 text-[13px] leading-[1.55] text-[#8E8E93]">{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* CTA */}
        <section className="border-t border-white/[0.08]">
          <div className="mx-auto max-w-[1200px] px-6 sm:px-10 py-28 flex flex-col lg:flex-row lg:items-end justify-between gap-10">
            <h2 className="text-[34px] sm:text-[48px] font-medium tracking-[-0.03em] leading-[1.08]">
              Point RepoWatch at a repository
              <br />
              <span className="text-[#8E8E93]">and see what it finds</span>
            </h2>
            <div className="flex items-center gap-6 shrink-0">
              <PillLink to={startTo}>{isAuthenticated ? 'Analyse a repository' : 'Create free account'}</PillLink>
              {!isAuthenticated && (
                <Link to="/login" className="text-[14px] text-white/60 hover:text-white transition-colors duration-150">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08]">
        <div className="mx-auto max-w-[1200px] px-6 sm:px-10 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <span className="text-[16px] font-medium tracking-[-0.02em]">RepoWatch</span>
          <nav className="flex flex-wrap items-center gap-8 text-[13px] text-white/50">
            <a href="#workflow" className="hover:text-white transition-colors duration-150">How it works</a>
            <a href="#agents" className="hover:text-white transition-colors duration-150">Agents</a>
            <a href="#platform" className="hover:text-white transition-colors duration-150">Platform</a>
            <Link to="/login" className="hover:text-white transition-colors duration-150">Sign in</Link>
          </nav>
          <span className="text-[13px] text-white/45">
            © 2026{' '}
            <a
              href="https://github.com/Dhruv5911"
              target="_blank"
              rel="noreferrer"
              className="text-white/65 hover:text-white transition-colors duration-150"
            >
              Dhruv Saldi (@Dhruv5911)
            </a>{' '}
            · All rights reserved
          </span>
        </div>
      </footer>
    </div>
  )
}
