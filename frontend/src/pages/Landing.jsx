import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bug,
  FileText,
  FlaskConical,
  GitBranch,
  MessageSquareCode,
  ShieldAlert,
  UserCheck,
} from 'lucide-react'
import Logo from '../components/Logo'
import SeverityBadge from '../components/SeverityBadge'
import { VerificationBadge } from '../components/Badges'
import { useAuth } from '../context/AuthContext'

const PREVIEW_FINDINGS = [
  {
    severity: 'critical',
    title: 'SQL query built with string formatting',
    location: 'app/db.py:42',
    cwe: 'CWE-89',
    agent: 'security',
    status: 'confirmed',
  },
  {
    severity: 'high',
    title: 'Unchecked None dereference on empty token payload',
    location: 'app/auth/session.py:87',
    cwe: null,
    agent: 'bug',
    status: 'unverified',
  },
  {
    severity: 'medium',
    title: 'Missing timeout on outbound webhook request',
    location: 'app/services/notify.py:29',
    cwe: 'CWE-400',
    agent: 'security',
    status: 'fixed',
  },
]

const AGENTS_CARDS = [
  {
    icon: Bug,
    title: 'Bug detection',
    accent: 'text-accent',
    bg: 'bg-accent-soft border-accent/25',
    desc: 'Spots logic errors, null/None dereferences, off-by-one loops, and unclosed resources across your codebase.',
  },
  {
    icon: ShieldAlert,
    title: 'Security analysis',
    accent: 'text-sev-critical',
    bg: 'bg-sev-critical/10 border-sev-critical/25',
    desc: 'Combines static rules with AI reasoning to flag injections, auth flaws, hardcoded secrets, and CWEs.',
  },
  {
    icon: FlaskConical,
    title: 'Test generation',
    accent: 'text-ok',
    bg: 'bg-ok/10 border-ok/25',
    desc: 'Drafts targeted unit tests for risky code paths. You review and approve them—RepoWatch never executes untrusted code.',
  },
  {
    icon: FileText,
    title: 'Code explanation',
    accent: 'text-ai',
    bg: 'bg-ai-soft border-ai/25',
    desc: 'Produces concise architecture notes and markdown summaries so reviewers understand context before reading diffs.',
  },
]

const PLATFORM_CARDS = [
  {
    icon: GitBranch,
    title: 'GitHub integration',
    desc: 'Inspect any public repository or connect an encrypted GitHub PAT for private repos, branch selection, and file-tree filtering.',
  },
  {
    icon: MessageSquareCode,
    title: 'Repo-aware assistant',
    desc: 'Ask questions grounded in hybrid BM25 + embedding retrieval over your repository chunks and findings—never blindly dumping the whole repo.',
  },
  {
    icon: UserCheck,
    title: 'Human-in-the-loop approval',
    desc: 'Confirm, mark false positive, or copy unified diffs yourself. RepoWatch never commits or writes to your repositories.',
  },
]

const STEPS = [
  {
    n: '01',
    title: 'Inspect & scope',
    desc: 'Paste a GitHub repository URL, pick a branch, and analyse the entire repo or select specific files from the tree.',
  },
  {
    n: '02',
    title: 'Run LangGraph agents',
    desc: 'Static analysers and specialised Gemini agents run in parallel to surface bugs, vulnerabilities, tests, and explanations.',
  },
  {
    n: '03',
    title: 'Verify & patch',
    desc: 'Triage findings with severity and CWE context, copy unified diff patches, approve generated tests, or ask the assistant.',
  },
]

export default function Landing() {
  const { isAuthenticated } = useAuth()

  return (
    <div className="min-h-screen bg-ink-900 text-fg flex flex-col">
      {/* Top nav */}
      <header className="sticky top-0 z-30 border-b border-line bg-ink-900/85 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 flex items-center justify-between">
          <Link to="/" className="hover:opacity-90">
            <Logo />
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated ? (
              <Link to="/app" className="btn btn-primary btn-sm">
                Open workspace <ArrowRight size={14} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="text-[13.5px] text-fg-2 hover:text-fg px-2 py-1 transition-colors duration-150">
                  Sign in
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm">
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-line">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-16 pb-16 sm:pt-24 sm:pb-24">
            <div className="max-w-3xl">
              <h1 className="text-[36px] sm:text-[52px] leading-[1.06] font-medium tracking-[-0.025em] text-fg">
                Ship safer code with review you control
              </h1>
              <p className="mt-5 text-[16px] sm:text-[18px] leading-[1.55] text-fg-2 max-w-2xl">
                RepoWatch inspects GitHub repositories with four specialised LangGraph agents and static analysis,
                returning verified findings, unified diff patches, and unit test drafts without ever touching your repo.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to={isAuthenticated ? '/app/analyze' : '/register'} className="btn btn-primary btn-lg">
                  {isAuthenticated ? 'Analyse a repository' : 'Create free account'}
                  <ArrowRight size={16} strokeWidth={1.5} />
                </Link>
                <Link to="/login" className="btn btn-secondary btn-lg">
                  Sign in to workspace
                </Link>
              </div>
            </div>

            {/* Realistic JSX Product Preview */}
            <div className="mt-12 rounded-2xl border border-line-2 bg-ink-850 overflow-hidden">
              <div className="flex items-center justify-between px-4 h-10 border-b border-line bg-ink-800">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[12px] text-fg-2">acme/payments-api</span>
                  <span className="text-fg-3">·</span>
                  <span className="font-mono text-[12px] text-fg-3">main</span>
                  <span className="text-fg-3">·</span>
                  <span className="font-mono text-[12px] text-fg-3">#42</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="tag border-ai/35 bg-ai-soft text-ai">AI + static</span>
                  <span className="tag border-ok/30 bg-ok/10 text-ok">Score 78</span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-line">
                {/* Left: Findings table preview */}
                <div className="lg:col-span-3 p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[12.5px] font-medium text-fg-2">Recent findings</span>
                    <span className="text-[11.5px] text-fg-3">3 of 14 shown</span>
                  </div>
                  <div className="rounded-lg border border-line bg-ink-900 overflow-hidden">
                    <table className="w-full text-left text-[12.5px]">
                      <thead>
                        <tr className="border-b border-line text-fg-3 text-[11.5px]">
                          <th className="py-2 px-3 font-medium">Severity</th>
                          <th className="py-2 px-3 font-medium">Finding</th>
                          <th className="py-2 px-3 font-medium hidden sm:table-cell">CWE</th>
                          <th className="py-2 px-3 font-medium text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {PREVIEW_FINDINGS.map((f) => (
                          <tr key={f.title} className="hover:bg-ink-800/60">
                            <td className="py-2.5 px-3">
                              <SeverityBadge severity={f.severity} />
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-fg truncate max-w-[240px]">{f.title}</div>
                              <div className="font-mono text-[11px] text-fg-3 mt-0.5">{f.location}</div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11.5px] text-fg-2 hidden sm:table-cell">
                              {f.cwe || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <VerificationBadge status={f.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Right: Unified diff snippet preview */}
                <div className="lg:col-span-2 p-4 sm:p-5 bg-ink-900/50">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[12.5px] font-medium text-fg-2">Proposed patch</span>
                    <span className="font-mono text-[11px] text-fg-3">app/db.py</span>
                  </div>
                  <div className="rounded-lg border border-line bg-ink-950 overflow-hidden font-mono text-[12px] leading-[19px]">
                    <div className="px-3 py-1.5 border-b border-line bg-ink-850 text-fg-3 text-[11px] flex items-center justify-between">
                      <span>patch.diff</span>
                      <span className="text-ai">security agent · 92%</span>
                    </div>
                    <pre className="p-3 overflow-x-auto">
                      <div className="text-fg-3">--- a/app/db.py</div>
                      <div className="text-fg-3">+++ b/app/db.py</div>
                      <div className="text-ai">@@ -40,3 +40,3 @@</div>
                      <div className="text-fg-2"> def get_user(cursor, email):</div>
                      <div className="bg-bad/15 text-[#ffadb0] px-1 -mx-1">
                        -    cursor.execute(f&quot;SELECT * FROM users WHERE email = &apos;&#123;email&#125;&apos;&quot;)
                      </div>
                      <div className="bg-ok/15 text-[#9be5bd] px-1 -mx-1">
                        +    cursor.execute(&quot;SELECT * FROM users WHERE email = %s&quot;, (email,))
                      </div>
                      <div className="text-fg-2">     return cursor.fetchone()</div>
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4 LangGraph Agents */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <div className="max-w-2xl">
            <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-tight">Four specialised LangGraph agents</h2>
            <p className="mt-2 text-[14px] text-fg-2">
              Each analysis orchestrates focused agents alongside static rules, then merges and deduplicates findings
              into a single reviewable report.
            </p>
          </div>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {AGENTS_CARDS.map((c) => {
              const Icon = c.icon
              return (
                <div key={c.title} className="card p-5 flex flex-col">
                  <div className={`size-9 rounded-lg border grid place-items-center ${c.bg}`}>
                    <Icon size={17} className={c.accent} strokeWidth={1.75} />
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium text-fg">{c.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-5 text-fg-2">{c.desc}</p>
                </div>
              )
            })}
          </div>

          {/* Additional platform capabilities */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            {PLATFORM_CARDS.map((c) => {
              const Icon = c.icon
              return (
                <div key={c.title} className="card p-5 bg-ink-850">
                  <div className="flex items-center gap-2.5">
                    <Icon size={16} className="text-accent" strokeWidth={1.75} />
                    <h3 className="text-[14px] font-medium text-fg">{c.title}</h3>
                  </div>
                  <p className="mt-2 text-[13px] leading-5 text-fg-2">{c.desc}</p>
                </div>
              )
            })}
          </div>
        </section>

        {/* How it works */}
        <section className="border-y border-line bg-ink-850/60">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
            <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-tight">How it works</h2>
            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-5">
              {STEPS.map((s) => (
                <div key={s.n} className="card p-5">
                  <div className="font-mono text-[12px] text-accent font-semibold">{s.n}</div>
                  <h3 className="mt-2 text-[15px] font-medium text-fg">{s.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-5 text-fg-2">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <div className="card p-7 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6 bg-ink-800 border-line-2">
            <div>
              <h2 className="text-[20px] sm:text-[24px] font-semibold tracking-tight">
                Ready to inspect your first repository?
              </h2>
              <p className="mt-1.5 text-[13.5px] text-fg-2 max-w-xl">
                Create an account in seconds or run the bundled vulnerable demo project to see every agent in action.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link to={isAuthenticated ? '/app' : '/register'} className="btn btn-primary btn-lg">
                {isAuthenticated ? 'Go to dashboard' : 'Get started'} <ArrowRight size={16} />
              </Link>
              {!isAuthenticated && (
                <Link to="/login" className="btn btn-secondary btn-lg">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12.5px] text-fg-3">
          <Logo />
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-fg">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-fg">
              Create account
            </Link>
            <span>Read-only analysis · Human-verified patches</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
