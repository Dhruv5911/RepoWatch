import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  Download,
  FlaskConical,
  GitBranch,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Select from '../components/Select'
import StatCard from '../components/StatCard'
import Tabs from '../components/Tabs'
import IssueCard from '../components/IssueCard'
import CodeBlock from '../components/CodeBlock'
import Markdown from '../components/Markdown'
import { ConfirmDialog, Drawer } from '../components/Modal'
import { ModeBadge, StatusBadge } from '../components/Badges'
import EmptyState, { ErrorState, InlineError } from '../components/EmptyState'
import Spinner, { PageLoader } from '../components/Spinner'
import {
  compareAnalysis,
  createDemoAnalysis,
  deleteAnalysis,
  exportAnalysis,
  getAnalysis,
  getAnalysisIssues,
  getAnalysisSource,
  getAnalysisTests,
  listAnalyses,
  updateTest,
} from '../api'
import { errorMessage } from '../api/client'
import {
  ACTIVE_STATUSES,
  CATEGORIES,
  SEVERITIES,
  SOURCES,
  capitalize,
  copyText,
  downloadBlob,
  formatDate,
  formatDuration,
  formatScore,
  scoreTone,
} from '../lib/format'

const SEV_RANK = { critical: 0, high: 1, medium: 2, low: 3, info: 4 }

export default function AnalysisDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const numericId = Number(id)

  const [analysis, setAnalysis] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [tab, setTab] = useState('issues')
  const [issues, setIssues] = useState([])
  const [tests, setTests] = useState([])
  const [repoAnalyses, setRepoAnalyses] = useState([])
  const [baselineId, setBaselineId] = useState('')
  const [comparison, setComparison] = useState(null)
  const [showDiff, setShowDiff] = useState(false)
  const [fileDrawer, setFileDrawer] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState('')

  // Issue filters / search / sort
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('severity')
  const [sevFilter, setSevFilter] = useState('')
  const [catFilter, setCatFilter] = useState('')
  const [langFilter, setLangFilter] = useState('')
  const [srcFilter, setSrcFilter] = useState('')

  const [testBusyId, setTestBusyId] = useState(null)
  const [testError, setTestError] = useState('')
  const [badgeCopied, setBadgeCopied] = useState(false)
  const [patchesCopied, setPatchesCopied] = useState(false)
  const [rerunBusy, setRerunBusy] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  const fileReqRef = useRef(0)
  const copyTimersRef = useRef({})

  useEffect(() => {
    const timers = copyTimersRef.current
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t))
    }
  }, [])

  // Reset all analysis-scoped state when switching between /app/analyses/:id routes
  useEffect(() => {
    setAnalysis(null)
    setIssues([])
    setTests([])
    setRepoAnalyses([])
    setBaselineId('')
    setComparison(null)
    setShowDiff(false)
    setFileDrawer(null)
    setError('')
    setDetailsError('')
    setTestError('')
    setDeleteError('')
    setDeleteOpen(false)
    setSearchQuery('')
    setSortBy('severity')
    setSevFilter('')
    setCatFilter('')
    setLangFilter('')
    setSrcFilter('')
    setTab('issues')
  }, [id])

  const loadOnce = useCallback(async () => {
    try {
      const a = await getAnalysis(id)
      setAnalysis(a)
      setError('')
      return a
    } catch (e) {
      setError(errorMessage(e, 'Could not load analysis'))
      return null
    } finally {
      setLoading(false)
    }
  }, [id])

  // Initial load + resilient polling while active (retries up to 3 transient errors)
  useEffect(() => {
    let timer
    let cancelled = false
    let failures = 0

    const tick = async () => {
      try {
        const a = await getAnalysis(id)
        if (cancelled) return
        failures = 0
        setAnalysis(a)
        setError('')
        setLoading(false)
        if (ACTIVE_STATUSES.includes(a.status)) {
          timer = setTimeout(tick, 2000)
        }
      } catch (e) {
        if (cancelled) return
        failures += 1
        setError(errorMessage(e, 'Could not load analysis'))
        setLoading(false)
        if (failures <= 3) {
          timer = setTimeout(tick, 2000 * failures)
        }
      }
    }

    setLoading(true)
    tick()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [id])

  // Fetch issues, tests, comparison & repo history once this exact analysis completes
  useEffect(() => {
    if (!analysis || analysis.id !== numericId || analysis.status !== 'completed') return
    let cancelled = false
    setDetailsLoading(true)
    setDetailsError('')
    Promise.all([
      getAnalysisIssues(id),
      getAnalysisTests(id),
      compareAnalysis(id).catch(() => null),
      listAnalyses(analysis.repository_id).catch(() => []),
    ])
      .then(([iss, tst, cmp, hist]) => {
        if (cancelled) return
        setIssues(iss || [])
        setTests(tst || [])
        const completedOthers = (hist || []).filter(
          (h) => h.status === 'completed' && h.id !== analysis.id,
        )
        setRepoAnalyses(completedOthers)
        if (cmp?.has_baseline) {
          setComparison(cmp)
          setBaselineId(String(cmp.baseline_id))
        } else {
          setComparison(null)
          setBaselineId('')
        }
      })
      .catch((e) => {
        if (!cancelled) setDetailsError(errorMessage(e, 'Could not load analysis results'))
      })
      .finally(() => {
        if (!cancelled) setDetailsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [analysis?.id, analysis?.status, analysis?.repository_id, numericId, id])

  const handleBaselineChange = async (nextId) => {
    setBaselineId(nextId)
    if (!nextId) return
    try {
      const cmp = await compareAnalysis(id, Number(nextId))
      setComparison(cmp?.has_baseline ? cmp : null)
    } catch {
      /* keep previous comparison */
    }
  }

  const languages = useMemo(() => {
    const s = new Set()
    for (const i of issues) if (i.language) s.add(i.language)
    return Array.from(s).sort()
  }, [issues])

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const rows = issues.filter((i) => {
      if (sevFilter && i.severity !== sevFilter) return false
      if (catFilter && i.category !== catFilter) return false
      if (langFilter && i.language !== langFilter) return false
      if (srcFilter && i.source !== srcFilter) return false
      if (q) {
        const hay = `${i.title || ''} ${i.file_path || ''} ${i.cwe || ''} ${i.description || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return [...rows].sort((a, b) => {
      if (sortBy === 'file') {
        return (a.file_path || '').localeCompare(b.file_path || '') || (a.line_number || 0) - (b.line_number || 0)
      }
      if (sortBy === 'confidence') {
        return (b.confidence ?? -1) - (a.confidence ?? -1)
      }
      return (SEV_RANK[a.severity] ?? 9) - (SEV_RANK[b.severity] ?? 9) || (a.file_path || '').localeCompare(b.file_path || '')
    })
  }, [issues, sevFilter, catFilter, langFilter, srcFilter, searchQuery, sortBy])

  const allPatchesText = useMemo(
    () =>
      issues
        .filter((i) => i.patch)
        .map((i) => `# ${i.title} (${i.file_path}:${i.line_number || 1})\n${i.patch}`)
        .join('\n\n'),
    [issues],
  )

  const handleIssueUpdated = (updated) => {
    setIssues((prev) => prev.map((it) => (it.id === updated.id ? updated : it)))
    // Refresh summary score after verification change
    getAnalysis(id).then((a) => setAnalysis(a)).catch(() => {})
  }

  const handleExport = async (format) => {
    try {
      const res = await exportAnalysis(id, format)
      const content = typeof res === 'string' ? res : JSON.stringify(res, null, 2)
      const ext = format === 'markdown' ? 'md' : format === 'sarif' ? 'sarif.json' : 'json'
      const mime = format === 'markdown' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8'
      downloadBlob(content, `repowatch-${id}.${ext}`, mime)
    } catch (e) {
      setDetailsError(errorMessage(e, 'Could not export report'))
    }
  }

  const handleCopyBadge = async () => {
    const score = analysis?.quality_score !== null && analysis?.quality_score !== undefined
      ? Math.round(analysis.quality_score)
      : 'N/A'
    const color =
      typeof score === 'number'
        ? score >= 80
          ? 'brightgreen'
          : score >= 60
            ? 'yellow'
            : 'red'
        : 'lightgrey'
    const md = `![RepoWatch Score](https://img.shields.io/badge/RepoWatch-${encodeURIComponent(`${score}/100`)}-${color})`
    if (await copyText(md)) {
      setBadgeCopied(true)
      clearTimeout(copyTimersRef.current.badge)
      copyTimersRef.current.badge = setTimeout(() => setBadgeCopied(false), 1800)
    }
  }

  const handleCopyAllPatches = async () => {
    if (!allPatchesText) return
    if (await copyText(allPatchesText)) {
      setPatchesCopied(true)
      clearTimeout(copyTimersRef.current.patches)
      copyTimersRef.current.patches = setTimeout(() => setPatchesCopied(false), 1800)
    }
  }

  const handleRerun = async () => {
    if (!analysis) return
    if (analysis.mode === 'demo') {
      setRerunBusy(true)
      try {
        const next = await createDemoAnalysis()
        navigate(`/app/analyses/${next.id}`)
      } catch (e) {
        setDetailsError(errorMessage(e, 'Could not restart demo analysis'))
        setRerunBusy(false)
      }
      return
    }
    const repoUrl = `https://github.com/${analysis.repository_name}`
    navigate(`/app/analyze?url=${encodeURIComponent(repoUrl)}`)
  }

  const handleConfirmDelete = async () => {
    setDeleting(true)
    setDeleteError('')
    try {
      await deleteAnalysis(id)
      navigate('/app/repositories', { replace: true })
    } catch (e) {
      setDeleteError(errorMessage(e, 'Could not delete analysis'))
      setDeleting(false)
    }
  }

  const handleViewFile = async (filePath, lineNumber) => {
    const reqId = ++fileReqRef.current
    setFileDrawer({ path: filePath, line: lineNumber, loading: true, error: '', data: null })
    try {
      const res = await getAnalysisSource(id, filePath)
      if (fileReqRef.current === reqId) {
        setFileDrawer({ path: filePath, line: lineNumber, loading: false, error: '', data: res })
      }
    } catch (e) {
      if (fileReqRef.current === reqId) {
        setFileDrawer({
          path: filePath,
          line: lineNumber,
          loading: false,
          error: errorMessage(e, 'Could not load file'),
          data: null,
        })
      }
    }
  }

  const handleTestApproval = async (test, nextStatus) => {
    const target = test.approval_status === nextStatus ? 'pending' : nextStatus
    setTestBusyId(test.id)
    setTestError('')
    try {
      const updated = await updateTest(test.id, target)
      setTests((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
    } catch (e) {
      setTestError(errorMessage(e, 'Could not update test approval'))
    } finally {
      setTestBusyId(null)
    }
  }

  if (loading && !analysis) return <PageLoader label="Loading analysis…" />
  if (error && !analysis) return <ErrorState message={error} onRetry={loadOnce} />
  if (!analysis) return null

  const isRunning = ACTIVE_STATUSES.includes(analysis.status)
  const sevCounts = analysis.severity_counts || {}
  const critCount = sevCounts.critical ?? 0
  const gate =
    analysis.status === 'completed'
      ? (analysis.quality_score ?? 0) >= 75 && critCount === 0
        ? { label: 'Gate: Passing', cls: 'border-ok/35 bg-ok/10 text-ok' }
        : (analysis.quality_score ?? 0) >= 50 && critCount === 0
          ? { label: 'Gate: Warning', cls: 'border-sev-medium/35 bg-sev-medium/10 text-sev-medium' }
          : { label: 'Gate: Failing', cls: 'border-bad/35 bg-bad/10 text-[#ff8a8d]' }
      : null

  return (
    <div className="anim-rise space-y-5">
      <div>
        <Link to="/app/repositories" className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-3 hover:text-fg mb-3">
          <ArrowLeft size={13} /> Repositories
        </Link>
        <PageHeader
          title={
            <span className="inline-flex flex-wrap items-center gap-2.5">
              <span>{analysis.repository_name}</span>
              <StatusBadge status={analysis.status} />
              <ModeBadge mode={analysis.mode} />
              {gate && (
                <span className={`tag ${gate.cls}`}>
                  <ShieldCheck size={11} />
                  {gate.label}
                </span>
              )}
            </span>
          }
          description={
            <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1 font-mono text-[12px]">
                <GitBranch size={12} /> {analysis.branch || 'main'}
              </span>
              <span>Started {formatDate(analysis.created_at)}</span>
              {analysis.files_analyzed !== undefined && <span>{analysis.files_analyzed} files analysed</span>}
            </span>
          }
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              {analysis.status === 'completed' && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCopyBadge}
                    title="Copy Shields.io README quality badge markdown"
                  >
                    {badgeCopied ? <Check size={13} className="text-ok" /> : <Copy size={13} strokeWidth={1.5} />}
                    {badgeCopied ? 'Copied badge' : 'README badge'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleExport('sarif')}
                    title="Export SARIF 2.1.0 for GitHub Code Scanning"
                  >
                    <Download size={13} strokeWidth={1.5} /> SARIF
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleExport('markdown')}
                    title="Export Markdown report"
                  >
                    <Download size={13} strokeWidth={1.5} /> MD
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleExport('json')}
                    title="Export JSON"
                  >
                    <Download size={13} strokeWidth={1.5} /> JSON
                  </button>
                </>
              )}
              {!isRunning && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleRerun}
                  disabled={rerunBusy}
                  title="Re-run analysis"
                >
                  <RefreshCw size={13} strokeWidth={1.5} />
                  {rerunBusy ? 'Starting…' : 'Re-run'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm px-2 text-fg-3 hover:text-[#ff8a8d]"
                onClick={() => {
                  setDeleteError('')
                  setDeleteOpen(true)
                }}
                title="Delete analysis"
                aria-label="Delete analysis"
              >
                <Trash2 size={14} />
              </button>
            </div>
          }
        />
      </div>

      {/* Transient polling error banner */}
      {error && (
        <div className="flex items-center justify-between gap-3">
          <InlineError message={error} />
          <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={loadOnce}>
            Retry
          </button>
        </div>
      )}

      {/* Mode explanation banners */}
      {analysis.mode === 'demo' && (
        <div className="flex items-start gap-2.5 rounded-xl border border-sev-medium/30 bg-sev-medium/10 px-4 py-3 text-[13px] text-fg-2">
          <FlaskConical size={16} className="text-sev-medium mt-0.5 shrink-0" />
          <div>
            <span className="font-medium text-fg">Demo analysis.</span> This report was generated on RepoWatch&apos;s
            bundled, intentionally vulnerable sample project using the real analysis pipeline.
          </div>
        </div>
      )}
      {analysis.mode === 'static_only' && (
        <div className="flex items-start gap-2.5 rounded-xl border border-line-2 bg-ink-800 px-4 py-3 text-[13px] text-fg-2">
          <Cpu size={16} className="text-fg-2 mt-0.5 shrink-0" />
          <div>
            <span className="font-medium text-fg">Static-only mode.</span> No Gemini API key is configured, so findings
            come from deterministic static analysers only. Add a key in{' '}
            <Link to="/app/settings" className="text-accent hover:underline">
              Settings
            </Link>{' '}
            to enable all four AI agents.
          </div>
        </div>
      )}

      {/* Running progress */}
      {isRunning && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Spinner size={16} />
              <div>
                <div className="text-[14px] font-medium text-fg">
                  {analysis.stage || capitalize(analysis.status)}…
                </div>
                <div className="text-[12px] text-fg-3">Polling automatically every 2 seconds</div>
              </div>
            </div>
            <span className="font-mono text-[13px] text-fg-2 tabular-nums">{analysis.progress ?? 0}%</span>
          </div>
          <div className="h-2 rounded-full bg-ink-700 overflow-hidden">
            <div
              className="h-full w-full origin-left bg-accent transition-transform duration-300"
              style={{ transform: `scaleX(${Math.min(100, Math.max(4, analysis.progress ?? 0)) / 100})` }}
            />
          </div>
          {(analysis.agent_runs || []).length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {analysis.agent_runs.map((r) => (
                <div key={r.agent} className="rounded-lg border border-line bg-ink-850 px-3 py-2 flex items-center justify-between">
                  <span className="text-[12.5px] font-medium capitalize text-fg">{r.agent}</span>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Interactive run comparison */}
      {analysis.status === 'completed' && comparison && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-medium text-fg">Compare against</span>
              {repoAnalyses.length > 0 ? (
                <Select
                  value={baselineId}
                  onChange={handleBaselineChange}
                  ariaLabel="Baseline analysis"
                  className="min-w-[165px]"
                  buttonClassName="h-8 text-[12.5px]"
                  options={repoAnalyses.map((r) => ({
                    value: String(r.id),
                    label: `#${r.id} · ${formatScore(r.quality_score)}/100`,
                    hint: `${r.branch || 'main'} · ${formatDate(r.created_at, false)}`,
                  }))}
                />
              ) : (
                <Link to={`/app/analyses/${comparison.baseline_id}`} className="font-mono text-[12px] text-accent hover:underline">
                  #{comparison.baseline_id}
                </Link>
              )}
              {comparison.score_delta !== null && (
                <span className={`font-mono text-[12.5px] tabular-nums ${comparison.score_delta >= 0 ? 'text-ok' : 'text-sev-critical'}`}>
                  {comparison.score_delta >= 0 ? `+${comparison.score_delta}` : comparison.score_delta} score
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-3 font-mono text-[12px] tabular-nums">
                <span className="text-ok">{comparison.resolved_count} resolved</span>
                <span className="text-sev-high">{comparison.new_count} new</span>
                <span className="text-fg-3">{comparison.unchanged_count} unchanged</span>
              </div>
              {(comparison.new_issues?.length > 0 || comparison.resolved_issues?.length > 0) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowDiff((v) => !v)}
                >
                  {showDiff ? 'Hide diff' : 'View diff'}
                  <ChevronDown size={13} className={`transition-transform ${showDiff ? 'rotate-180' : ''}`} />
                </button>
              )}
            </div>
          </div>

          {showDiff && (
            <div className="border-t border-line bg-ink-850/60 p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-[12.5px]">
              <div>
                <h4 className="font-medium text-sev-high mb-2">New issues ({comparison.new_issues?.length || 0})</h4>
                {comparison.new_issues?.length ? (
                  <ul className="space-y-1.5">
                    {comparison.new_issues.map((ni, idx) => (
                      <li key={idx} className="rounded-lg border border-line bg-ink-900 px-3 py-2 flex items-center justify-between gap-2">
                        <span className="truncate text-fg">{ni.title}</span>
                        <span className="font-mono text-[11px] text-fg-3 shrink-0">
                          {ni.file_path.split('/').pop()}:{ni.line_number || '?'}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-fg-3">No newly introduced issues.</p>
                )}
              </div>
              <div>
                <h4 className="font-medium text-ok mb-2">Resolved issues ({comparison.resolved_issues?.length || 0})</h4>
                {comparison.resolved_issues?.length ? (
                  <ul className="space-y-1.5">
                    {comparison.resolved_issues.map((ri, idx) => (
                      <li key={idx} className="rounded-lg border border-line bg-ink-900 px-3 py-2 flex items-center justify-between gap-2">
                        <span className="truncate text-fg-2 line-through decoration-fg-3/60">{ri.title}</span>
                        <span className="font-mono text-[11px] text-fg-3 shrink-0">
                          {ri.file_path.split('/').pop()}:{ri.line_number || '?'}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-fg-3">No issues resolved since baseline.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Failed */}
      {analysis.status === 'failed' && (
        <div className="card border-bad/35 bg-bad/10 p-5 flex items-start gap-3">
          <AlertTriangle size={18} className="text-[#ff8a8d] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-[14px] font-medium text-[#ff8a8d]">Analysis failed</h3>
            <p className="mt-1 text-[13px] text-fg-2">
              {analysis.error || 'An unexpected error occurred while running the analysis.'}
            </p>
          </div>
        </div>
      )}

      {/* Completed */}
      {analysis.status === 'completed' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <StatCard
              label="Quality score"
              value={formatScore(analysis.quality_score)}
              valueClass={scoreTone(analysis.quality_score)}
              hint="0–100"
            />
            <StatCard label="Total issues" value={analysis.total_issues ?? issues.length} />
            <StatCard
              label="Critical"
              value={sevCounts.critical ?? 0}
              valueClass={sevCounts.critical ? 'text-sev-critical' : ''}
            />
            <StatCard
              label="High"
              value={sevCounts.high ?? 0}
              valueClass={sevCounts.high ? 'text-sev-high' : ''}
            />
            <StatCard label="Medium" value={sevCounts.medium ?? 0} />
            <StatCard label="Low / Info" value={(sevCounts.low ?? 0) + (sevCounts.info ?? 0)} />
          </div>

          {analysis.summary && (
            <div className="card p-5">
              <h3 className="text-[13px] font-medium text-fg-3 mb-2">Analysis summary</h3>
              <Markdown text={analysis.summary} />
            </div>
          )}

          {detailsError && <InlineError message={detailsError} />}

          <div>
            <Tabs
              active={tab}
              onChange={setTab}
              tabs={[
                { id: 'issues', label: 'Issues', count: issues.length },
                { id: 'tests', label: 'Generated tests', count: tests.length },
                { id: 'agents', label: 'Agents', count: (analysis.agent_runs || []).length },
              ]}
            />

            {tab === 'issues' && (
              <div className="mt-4 space-y-3">
                {/* Search + Filter + Sort bar */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search issues, files, CWE…"
                      aria-label="Search issues"
                      className="input pl-8 h-9 text-[12.5px]"
                    />
                  </div>
                  <Select
                    value={sevFilter}
                    onChange={(val) => setSevFilter(val)}
                    ariaLabel="Filter by severity"
                    className="min-w-[130px]"
                    options={[
                      { value: '', label: 'All severities' },
                      ...SEVERITIES.map((s) => ({ value: s, label: capitalize(s) })),
                    ]}
                  />
                  <Select
                    value={catFilter}
                    onChange={(val) => setCatFilter(val)}
                    ariaLabel="Filter by category"
                    className="min-w-[140px]"
                    options={[
                      { value: '', label: 'All categories' },
                      ...CATEGORIES.map((c) => ({ value: c, label: capitalize(c) })),
                    ]}
                  />
                  <Select
                    value={langFilter}
                    onChange={(val) => setLangFilter(val)}
                    ariaLabel="Filter by language"
                    className="min-w-[130px]"
                    options={[
                      { value: '', label: 'All languages' },
                      ...languages.map((l) => ({ value: l, label: l })),
                    ]}
                  />
                  <Select
                    value={srcFilter}
                    onChange={(val) => setSrcFilter(val)}
                    ariaLabel="Filter by source"
                    className="min-w-[125px]"
                    options={[
                      { value: '', label: 'All sources' },
                      ...SOURCES.map((s) => ({ value: s, label: capitalize(s) })),
                    ]}
                  />
                  <Select
                    value={sortBy}
                    onChange={(val) => setSortBy(val)}
                    ariaLabel="Sort issues"
                    className="min-w-[135px]"
                    options={[
                      { value: 'severity', label: 'Sort: Severity' },
                      { value: 'file', label: 'Sort: File path' },
                      { value: 'confidence', label: 'Sort: Confidence' },
                    ]}
                  />
                  {(searchQuery || sevFilter || catFilter || langFilter || srcFilter) && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setSearchQuery('')
                        setSevFilter('')
                        setCatFilter('')
                        setLangFilter('')
                        setSrcFilter('')
                      }}
                    >
                      Clear
                    </button>
                  )}
                  {allPatchesText && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm ml-auto"
                      onClick={handleCopyAllPatches}
                    >
                      {patchesCopied ? <Check size={13} className="text-ok" /> : <Copy size={13} strokeWidth={1.5} />}
                      {patchesCopied ? 'Copied patches' : 'Copy all patches'}
                    </button>
                  )}
                </div>

                {detailsLoading ? (
                  <PageLoader label="Loading issues…" />
                ) : filteredIssues.length ? (
                  <div className="space-y-2.5">
                    {filteredIssues.map((issue) => (
                      <IssueCard key={issue.id} issue={issue} onUpdated={handleIssueUpdated} onViewFile={handleViewFile} />
                    ))}
                  </div>
                ) : (
                  <div className="card">
                    <EmptyState
                      title={issues.length ? 'No issues match your filters' : 'No issues found'}
                      description={
                        issues.length
                          ? 'Try clearing one or more filters to view all findings.'
                          : 'This analysis completed without reporting any issues.'
                      }
                    />
                  </div>
                )}
              </div>
            )}

            {tab === 'tests' && (
              <div className="mt-4 space-y-4">
                <div className="flex items-start gap-2.5 rounded-lg border border-line bg-ink-850 px-3.5 py-2.5 text-[12.5px] text-fg-2">
                  <Info size={15} className="text-accent mt-0.5 shrink-0" />
                  <span>
                    Generated tests are <span className="text-fg font-medium">never executed by the server</span>. Review,
                    approve or reject each test, then copy it into your repository to run locally or in CI.
                  </span>
                </div>
                {testError && <InlineError message={testError} />}
                {detailsLoading ? (
                  <PageLoader label="Loading generated tests…" />
                ) : tests.length ? (
                  tests.map((t) => (
                    <div key={t.id} className="card p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[13px] font-medium text-fg">{t.file_path}</span>
                            {t.framework && <span className="tag border-line bg-ink-700 text-fg-2">{t.framework}</span>}
                            {t.language && <span className="tag border-line bg-ink-700 text-fg-2">{t.language}</span>}
                            <StatusBadge status={t.approval_status} />
                          </div>
                          {t.target_file && (
                            <div className="text-[12px] text-fg-3 mt-0.5 font-mono">Target: {t.target_file}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            title="Download test file"
                            onClick={() =>
                              downloadBlob(
                                t.test_code || '',
                                (t.file_path || 'generated_test.txt').split('/').pop(),
                                'text/plain;charset=utf-8',
                              )
                            }
                          >
                            <Download size={14} strokeWidth={1.5} /> Download
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${t.approval_status === 'approved' ? 'btn-primary' : 'btn-secondary'}`}
                            disabled={testBusyId === t.id}
                            onClick={() => handleTestApproval(t, 'approved')}
                          >
                            <Check size={14} /> Approve
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${t.approval_status === 'rejected' ? 'btn-danger' : 'btn-secondary'}`}
                            disabled={testBusyId === t.id}
                            onClick={() => handleTestApproval(t, 'rejected')}
                          >
                            <XCircle size={14} /> Reject
                          </button>
                        </div>
                      </div>
                      {t.description && <p className="text-[13px] text-fg-2">{t.description}</p>}
                      <CodeBlock code={t.test_code} title={t.file_path} language={t.language} />
                    </div>
                  ))
                ) : (
                  <div className="card">
                    <EmptyState
                      title="No generated tests"
                      description="Enable the Test generation agent or run in AI mode to generate unit test drafts."
                    />
                  </div>
                )}
              </div>
            )}

            {tab === 'agents' && (
              <div className="mt-4 card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Agent</th>
                        <th>Status</th>
                        <th className="text-right">Issues found</th>
                        <th className="text-right">Duration</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(analysis.agent_runs || []).map((r) => (
                        <tr key={r.agent}>
                          <td className="font-medium capitalize text-fg">{r.agent}</td>
                          <td>
                            <StatusBadge status={r.status} />
                          </td>
                          <td className="text-right tabular-nums text-fg-2">{r.issues_found ?? 0}</td>
                          <td className="text-right tabular-nums text-fg-2">{formatDuration(r.duration_ms)}</td>
                          <td className="text-[12.5px] text-fg-3 max-w-md truncate">{r.error || '—'}</td>
                        </tr>
                      ))}
                      {!(analysis.agent_runs || []).length && (
                        <tr>
                          <td colSpan={5} className="text-center text-fg-3 py-8">
                            No agent run metadata recorded.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <Drawer
        open={Boolean(fileDrawer)}
        onClose={() => {
          fileReqRef.current += 1
          setFileDrawer(null)
        }}
        title={fileDrawer?.path || 'Source file'}
        subtitle={fileDrawer?.line ? `Highlighted line ${fileDrawer.line}` : undefined}
        width="max-w-3xl"
      >
        {fileDrawer?.loading && <PageLoader label="Loading source file…" />}
        {fileDrawer?.error && <InlineError message={fileDrawer.error} />}
        {fileDrawer?.data && (
          <CodeBlock
            code={fileDrawer.data.content}
            startLine={1}
            title={fileDrawer.data.path}
            language={fileDrawer.data.language}
            highlight={fileDrawer.line ? [fileDrawer.line, fileDrawer.line] : undefined}
          />
        )}
      </Drawer>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete analysis?"
        message={
          <div className="space-y-3">
            <p>
              This will permanently delete analysis #{analysis.id} for &quot;{analysis.repository_name}&quot;, including
              its issues and generated tests.
            </p>
            {deleteError && <InlineError message={deleteError} />}
          </div>
        }
        confirmLabel="Delete analysis"
        busy={deleting}
        onCancel={() => !deleting && setDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
