import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, AlertOctagon, ArrowUpRight, Bot, Bug, Code2, FileText, FlaskConical, FolderGit2, Gauge, GitBranch, LayoutGrid, List, Plus, ShieldAlert } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import StatCard from '../components/StatCard'
import { ModeBadge, StatusBadge } from '../components/Badges'
import EmptyState, { ErrorState, InlineError } from '../components/EmptyState'
import { PageLoader } from '../components/Spinner'
import { ChartCard, ChartEmpty, axisProps, gridProps, tooltipStyle } from '../components/charts'
import { useAsync } from '../hooks/useAsync'
import { createDemoAnalysis, getDashboardStats } from '../api'
import { errorMessage } from '../api/client'
import { SEVERITIES, SEVERITY_COLORS, CHART_COLORS, capitalize, formatScore, langColor, scoreTone, timeAgo } from '../lib/format'
import AnalysesTable from '../components/AnalysesTable'

export function DemoButton({ className = 'btn-secondary', label = 'Run demo analysis' }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async () => {
    setBusy(true)
    setError('')
    try {
      const a = await createDemoAnalysis()
      navigate(`/app/analyses/${a.id}`)
    } catch (e) {
      setError(errorMessage(e, 'Could not start demo analysis'))
      setBusy(false)
    }
  }
  return (
    <span className="inline-flex flex-col items-center gap-2">
      <button
        className={`btn ${className}`}
        onClick={run}
        disabled={busy}
        title="Analyses a small, intentionally vulnerable sample project bundled with RepoWatch"
      >
        <FlaskConical size={15} strokeWidth={1.5} />
        {busy ? 'Starting…' : label}
      </button>
      {error && <InlineError message={error} />}
    </span>
  )
}

const PIPELINE_AGENTS = [
  { id: 'bug', icon: Bug, name: 'Bug agent', tag: 'Logic & leaks', detail: 'Flags null dereferences, unreachable code, and resource leaks.', cta: 'View code reviews', to: '/app/reviews' },
  { id: 'security', icon: ShieldAlert, name: 'Security', tag: 'CWE & secrets', detail: 'Maps injection, hardcoded secrets, and unsafe deserialisation to CWEs.', cta: 'View security reports', to: '/app/security' },
  { id: 'tests', icon: FlaskConical, name: 'Test gen', tag: 'Edge cases', detail: 'Drafts unit tests in pytest/jest for human approval (never executed).', cta: 'Run new analysis', to: '/app/analyze' },
  { id: 'explain', icon: FileText, name: 'Explainer', tag: 'Refactors', detail: 'Explains why findings matter and proposes refactored snippets.', cta: 'View code reviews', to: '/app/reviews' },
]

export default function Overview() {
  const { data, error, loading, reload } = useAsync(getDashboardStats, [])
  const [activeAgent, setActiveAgent] = useState('security')
  const [recentView, setRecentView] = useState('cards')

  if (loading && !data) return <PageLoader label="Loading overview…" />

  const header = (
    <PageHeader
      title="Overview"
      description="Findings across the latest completed analysis of each repository"
      actions={
        <div className="flex items-center gap-2">
          <Link to="/app/quick-scan" className="btn btn-secondary">
            <Code2 size={15} /> Quick scan
          </Link>
          <Link to="/app/analyze" className="btn btn-primary">
            <Plus size={15} /> New analysis
          </Link>
        </div>
      }
    />
  )

  if (error)
    return (
      <>
        {header}
        <ErrorState message={error} onRetry={reload} />
      </>
    )

  const s = data || {}
  const isEmpty = !s.total_analyses && !(s.recent_analyses || []).length

  if (isEmpty)
    return (
      <>
        {header}
        <div className="card">
          <EmptyState
            icon={FolderGit2}
            title="No analyses yet"
            description="Paste a GitHub repository URL to run bug, security and test-generation agents on it. Or try the bundled demo — a small, intentionally vulnerable sample project — to see what a report looks like."
          >
            <Link to="/app/analyze" className="btn btn-primary">
              <Plus size={15} /> Analyse a repository
            </Link>
            <DemoButton label="Run demo analysis (sample project)" />
          </EmptyState>
        </div>
      </>
    )

  const sevData = SEVERITIES.map((sev) => ({
    severity: capitalize(sev),
    key: sev,
    count: (s.severity_distribution || []).find((d) => d.severity === sev)?.count || 0,
  }))
  const catData = [...(s.category_distribution || [])]
    .sort((a, b) => b.count - a.count)
    .map((d) => ({ ...d, label: capitalize(d.category) }))
  const langData = [...(s.language_distribution || [])].sort((a, b) => b.count - a.count).slice(0, 8)
  const langTotal = langData.reduce((acc, d) => acc + d.count, 0)
  const timeData = (s.issues_over_time || []).map((d) => ({
    ...d,
    label: new Date(d.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }),
  }))

  return (
    <div className="anim-rise">
      {header}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 anim-stagger">
        <StatCard label="Repositories analysed" value={s.total_repositories ?? 0} hint={`${s.total_analyses ?? 0} analyses run`} icon={FolderGit2} />
        <StatCard label="Open issues" value={s.total_issues ?? 0} hint="Latest analysis per repository" icon={Activity} />
        <StatCard
          label="Critical security issues"
          value={s.critical_security_issues ?? 0}
          valueClass={s.critical_security_issues ? 'text-sev-critical' : ''}
          hint="Severity critical, category security"
          icon={AlertOctagon}
        />
        <StatCard
          label="Average quality score"
          value={formatScore(s.average_quality_score)}
          valueClass={scoreTone(s.average_quality_score)}
          hint="0–100, higher is better"
          icon={Gauge}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ChartCard title="Issues over time" description="Bugs vs security findings, last 30 days" className="xl:col-span-2">
          {timeData.length ? (
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gBugs" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F5BB6C" stopOpacity={0.25} />
                      <stop offset="100%" stopColor="#F5BB6C" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gSec" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f2555a" stopOpacity={0.2} />
                      <stop offset="100%" stopColor="#f2555a" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} minTickGap={24} />
                  <YAxis {...axisProps} allowDecimals={false} />
                  <Tooltip {...tooltipStyle} cursor={{ stroke: 'rgba(255,255,255,0.12)' }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: '#8E8E93' }} />
                  <Area type="monotone" dataKey="bugs" name="Bugs" stroke="#F5BB6C" strokeWidth={1.75} fill="url(#gBugs)" />
                  <Area type="monotone" dataKey="security" name="Security" stroke="#f2555a" strokeWidth={1.75} fill="url(#gSec)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty height={300} label="No completed analyses in the last 30 days" />
          )}
        </ChartCard>

        <ChartCard title="Severity distribution">
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sevData} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid {...gridProps} horizontal={false} vertical />
                <XAxis type="number" {...axisProps} allowDecimals={false} />
                <YAxis type="category" dataKey="severity" {...axisProps} width={64} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="count" name="Issues" radius={[0, 4, 4, 0]} barSize={18}>
                  {sevData.map((d) => (
                    <Cell key={d.key} fill={SEVERITY_COLORS[d.key]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Category distribution">
          {catData.length ? (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={catData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} interval={0} />
                  <YAxis {...axisProps} allowDecimals={false} />
                  <Tooltip {...tooltipStyle} />
                  <Bar dataKey="count" name="Issues" radius={[4, 4, 0, 0]} barSize={28}>
                    {catData.map((d, i) => (
                      <Cell key={d.category} fill={d.category === 'security' ? '#f2555a' : CHART_COLORS[i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 6]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty />
          )}
        </ChartCard>

        <ChartCard title="Language distribution" description="Issues by source language">
          {langData.length ? (
            <div className="space-y-4">
              <div className="flex h-2 rounded-full overflow-hidden bg-ink-700">
                {langData.map((d, i) => (
                  <div
                    key={d.language}
                    style={{ width: `${(d.count / langTotal) * 100}%`, backgroundColor: langColor(d.language, i) }}
                    title={`${d.language}: ${d.count}`}
                  />
                ))}
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                {langData.map((d, i) => (
                  <li key={d.language} className="flex items-center gap-2 text-[13px]">
                    <span className="size-2 rounded-full" style={{ backgroundColor: langColor(d.language, i) }} />
                    <span className="text-fg">{d.language}</span>
                    <span className="ml-auto tabular-nums text-fg-2">{d.count}</span>
                    <span className="w-10 text-right tabular-nums text-fg-3 text-[12px]">
                      {Math.round((d.count / langTotal) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ChartEmpty />
          )}
        </ChartCard>
      </div>

      <div className="mt-4 grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="card xl:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 h-12 border-b border-line">
            <h3 className="text-[14px] font-medium">Recent analyses</h3>
            <div className="flex items-center gap-3">
              <div className="inline-flex rounded-full border border-white/10 bg-[#0A0A0D] p-0.5" role="group" aria-label="Recent analyses view">
                <button
                  type="button"
                  onClick={() => setRecentView('cards')}
                  aria-pressed={recentView === 'cards'}
                  title="Card view"
                  className={`grid place-items-center size-6 rounded-full transition-colors ${
                    recentView === 'cards' ? 'bg-white/[0.15] text-white' : 'text-fg-3 hover:text-fg-2'
                  }`}
                >
                  <LayoutGrid size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => setRecentView('table')}
                  aria-pressed={recentView === 'table'}
                  title="Table view"
                  className={`grid place-items-center size-6 rounded-full transition-colors ${
                    recentView === 'table' ? 'bg-white/[0.15] text-white' : 'text-fg-3 hover:text-fg-2'
                  }`}
                >
                  <List size={12} />
                </button>
              </div>
              <Link to="/app/repositories" className="text-[12.5px] text-fg-2 hover:text-fg">
                All repositories
              </Link>
            </div>
          </div>

          {recentView === 'table' ? (
            <AnalysesTable analyses={s.recent_analyses || []} />
          ) : (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {(s.recent_analyses || []).slice(0, 6).map((a) => {
                const leaf = (a.repository_name || 'RW').split('/').pop() || 'RW'
                const init = leaf.replace(/[^A-Za-z0-9]+/g, ' ').trim().slice(0, 2).toUpperCase() || 'RW'
                return (
                  <Link
                    key={a.id}
                    to={`/app/analyses/${a.id}`}
                    className="group rounded-xl border border-white/[0.08] bg-[#0B0B0E] hover:border-white/[0.18] hover:bg-[#111116] p-3.5 flex flex-col gap-3 transition-[border-color,background-color] duration-150"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <StatusBadge status={a.status} />
                        <ModeBadge mode={a.mode} />
                      </div>
                      <span className={`font-mono text-[15px] font-semibold tabular-nums ${scoreTone(a.quality_score)}`}>
                        {formatScore(a.quality_score)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-full shrink-0 grid place-items-center bg-accent/15 border border-accent/35 text-accent text-[11px] font-semibold">
                        {init}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-medium text-fg truncate group-hover:text-white">
                          {a.repository_name}
                        </div>
                        <div className="flex items-center gap-2 text-[11.5px] text-fg-3 mt-0.5">
                          <span className="inline-flex items-center gap-1 font-mono truncate">
                            <GitBranch size={10} /> {a.branch || 'main'}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {a.status === 'completed' ? `${a.total_issues} issues` : `${a.progress ?? 0}%`}
                          </span>
                          <span>·</span>
                          <span className="whitespace-nowrap">{timeAgo(a.created_at)}</span>
                        </div>
                      </div>
                    </div>
                  </Link>
                )
              })}
              {!(s.recent_analyses || []).length && (
                <div className="sm:col-span-2 py-8 text-center text-[13px] text-fg-3">No analyses yet.</div>
              )}
            </div>
          )}
        </div>

        {/* Animated LangGraph Pipeline & Quick-Ask Card */}
        <div className="card p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-[13px] font-medium text-fg">
                <span className="size-1.5 rounded-full bg-accent" />
                LangGraph pipeline
              </span>
              <Link to="/app/analyze" className="text-[12px] text-accent hover:underline inline-flex items-center gap-1">
                Run <ArrowUpRight size={12} />
              </Link>
            </div>

            {/* Node-graph with animated bezier connector wires */}
            <div className="relative mt-4">
              <svg
                className="pointer-events-none hidden sm:block absolute inset-0 w-full h-full"
                viewBox="0 0 320 156"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d="M 148 34 C 160 34, 160 78, 172 78" fill="none" stroke="rgba(245,187,108,0.22)" strokeWidth="1.25" />
                <path d="M 148 34 C 160 34, 160 78, 172 78" fill="none" stroke="#F5BB6C" strokeWidth="1.5" className="anim-flow" />
                <path d="M 148 122 C 160 122, 160 78, 172 78" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1.25" />
                <path d="M 148 122 C 160 122, 160 78, 172 78" fill="none" stroke="#F5BB6C" strokeWidth="1.5" className="anim-flow" />
              </svg>

              <div className="grid grid-cols-2 gap-2.5 relative">
                {PIPELINE_AGENTS.map(({ id, icon: Icon, name, tag }) => {
                  const selected = activeAgent === id
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveAgent(id)}
                      aria-pressed={selected}
                      className={`group rounded-xl border p-3 text-left transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 active:scale-[0.98] ${
                        selected
                          ? 'border-accent/55 bg-accent/10'
                          : 'border-white/[0.08] bg-[#050506] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Icon size={15} strokeWidth={1.5} className="text-accent" />
                        <span
                          className={`size-1.5 rounded-full transition-colors ${
                            selected ? 'bg-accent' : 'bg-white/20 group-hover:bg-accent/70'
                          }`}
                        />
                      </div>
                      <div className="mt-2 text-[12.5px] font-medium text-fg">{name}</div>
                      <div className="text-[11.5px] text-fg-3">{tag}</div>
                    </button>
                  )
                })}
              </div>

              {(() => {
                const info = PIPELINE_AGENTS.find((a) => a.id === activeAgent) || PIPELINE_AGENTS[1]
                return (
                  <div
                    key={info.id}
                    className="mt-3 rounded-xl border border-white/[0.08] bg-[#050506] px-3 py-2.5 flex items-center justify-between gap-3 anim-fade"
                  >
                    <p className="text-[12px] text-fg-2 leading-4">{info.detail}</p>
                    <Link
                      to={info.to}
                      className="text-[11.5px] font-medium text-accent hover:underline whitespace-nowrap inline-flex items-center gap-0.5 shrink-0"
                    >
                      {info.cta} <ArrowUpRight size={12} />
                    </Link>
                  </div>
                )
              })()}
            </div>
          </div>

          <Link
            to="/app/assistant"
            className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#050506] px-3.5 py-3 hover:border-accent/40 transition-[border-color,transform] duration-200 hover:-translate-y-0.5"
          >
            <span className="inline-flex items-center gap-2.5 text-[13px] text-fg-2">
              <Bot size={16} strokeWidth={1.5} className="text-accent" />
              Ask RepoWatch Assistant
            </span>
            <span className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-white text-[#020202] text-[12px] font-medium">
              Open <ArrowUpRight size={12} />
            </span>
          </Link>
        </div>
      </div>
    </div>
  )
}
