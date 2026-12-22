import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  CheckSquare,
  FlaskConical,
  GitBranch,
  GitFork,
  Globe,
  Lock,
  Play,
  Search,
  Star,
} from 'lucide-react'
import PageHeader from '../components/PageHeader'
import FileTree from '../components/FileTree'
import { InlineError } from '../components/EmptyState'
import Spinner from '../components/Spinner'
import { createAnalysis, createDemoAnalysis, getRepoTree, inspectRepo } from '../api'
import { errorMessage } from '../api/client'
import { AGENTS, GITHUB_URL_RE, langColor } from '../lib/format'

export default function NewAnalysis() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const initialUrl = searchParams.get('url') || ''

  const [url, setUrl] = useState(initialUrl)
  const [inspecting, setInspecting] = useState(false)
  const [inspectError, setInspectError] = useState('')
  const [repo, setRepo] = useState(null)
  const [branch, setBranch] = useState('')

  const [treeLoading, setTreeLoading] = useState(false)
  const [treeError, setTreeError] = useState('')
  const [tree, setTree] = useState(null)

  const [scope, setScope] = useState('all') // 'all' | 'selected'
  const [selectedFiles, setSelectedFiles] = useState(() => new Set())
  const [agents, setAgents] = useState(() => new Set(AGENTS.map((a) => a.id)))

  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')
  const [demoBusy, setDemoBusy] = useState(false)

  const handleInspect = async (e, overrideUrl) => {
    e?.preventDefault()
    const targetUrl = (overrideUrl ?? url).trim().replace(/\/+$/, '')
    if (!GITHUB_URL_RE.test(targetUrl)) {
      setInspectError('Enter a valid GitHub repository URL like https://github.com/owner/repo')
      return
    }
    setInspecting(true)
    setInspectError('')
    setRepo(null)
    setTree(null)
    setSelectedFiles(new Set())
    try {
      const meta = await inspectRepo(targetUrl)
      setRepo(meta)
      setBranch(meta.default_branch || meta.branches?.[0] || 'main')
    } catch (err) {
      setInspectError(errorMessage(err, 'Could not inspect repository'))
    } finally {
      setInspecting(false)
    }
  }

  // Auto-inspect if ?url= is prefilled with a valid GitHub URL
  useEffect(() => {
    if (initialUrl && GITHUB_URL_RE.test(initialUrl.trim())) {
      handleInspect(null, initialUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Fetch file tree whenever repo or branch changes
  useEffect(() => {
    if (!repo || !branch) return
    let cancelled = false
    setTreeLoading(true)
    setTreeError('')
    getRepoTree(repo.html_url || url.trim(), branch)
      .then((res) => {
        if (!cancelled) {
          setTree(res)
          setSelectedFiles(new Set())
        }
      })
      .catch((err) => {
        if (!cancelled) setTreeError(errorMessage(err, 'Could not load repository file tree'))
      })
      .finally(() => {
        if (!cancelled) setTreeLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [repo, branch, url])

  const langEntries = useMemo(() => {
    if (!repo?.languages) return []
    const entries = Object.entries(repo.languages).sort((a, b) => b[1] - a[1])
    const total = entries.reduce((acc, [, v]) => acc + v, 0) || 1
    return entries.slice(0, 6).map(([name, bytes]) => ({
      name,
      bytes,
      pct: Math.round((bytes / total) * 100),
    }))
  }, [repo])

  const toggleAgent = (id) => {
    setAgents((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const startAnalysis = async () => {
    if (!repo) return
    if (agents.size === 0) {
      setStartError('Select at least one analysis agent.')
      return
    }
    if (scope === 'selected' && selectedFiles.size === 0) {
      setStartError('Select at least one analyzable file, or switch to "Entire repository".')
      return
    }
    setStarting(true)
    setStartError('')
    try {
      const body = {
        github_url: repo.html_url || url.trim().replace(/\/+$/, ''),
        branch,
        agents: Array.from(agents),
        ...(scope === 'selected' ? { file_paths: Array.from(selectedFiles) } : {}),
      }
      const created = await createAnalysis(body)
      navigate(`/app/analyses/${created.id}`)
    } catch (err) {
      setStartError(errorMessage(err, 'Could not start analysis'))
      setStarting(false)
    }
  }

  const runDemo = async () => {
    setDemoBusy(true)
    setStartError('')
    try {
      const created = await createDemoAnalysis()
      navigate(`/app/analyses/${created.id}`)
    } catch (err) {
      setStartError(errorMessage(err, 'Could not start demo analysis'))
      setDemoBusy(false)
    }
  }

  return (
    <div className="anim-rise max-w-4xl">
      <PageHeader
        title="New analysis"
        description="Inspect a GitHub repository, pick a branch and file scope, and launch RepoWatch agents."
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={runDemo}
            disabled={demoBusy || starting}
            title="Analyse the bundled intentionally-vulnerable sample project"
          >
            <FlaskConical size={15} />
            {demoBusy ? 'Starting demo…' : 'Run demo analysis'}
          </button>
        }
      />

      {/* Step 1: Repository URL */}
      <div className="card p-5">
        <div className="flex items-center gap-2 text-[13px] font-medium text-fg mb-3">
          <span className="size-5 rounded-full bg-accent-soft text-accent text-[11px] font-semibold grid place-items-center">
            1
          </span>
          Repository URL
        </div>
        <form onSubmit={handleInspect} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <input
              type="url"
              className="input pl-9 font-mono text-[12.5px]"
              placeholder="https://github.com/owner/repo"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
          </div>
          <button type="submit" className="btn btn-primary" disabled={inspecting}>
            {inspecting ? (
              <>
                <Spinner size={14} /> Inspecting…
              </>
            ) : (
              'Inspect repository'
            )}
          </button>
        </form>
        {inspectError && (
          <div className="mt-3">
            <InlineError message={inspectError} />
          </div>
        )}

        {/* Repo metadata card */}
        {repo && (
          <div className="mt-5 pt-5 border-t border-line space-y-4 anim-fade">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[16px] font-semibold text-fg">{repo.full_name}</h2>
                  <span className="tag border-line bg-ink-700 text-fg-2">
                    {repo.private ? <Lock size={11} /> : <Globe size={11} />}
                    {repo.private ? 'Private' : 'Public'}
                  </span>
                  {repo.primary_language && (
                    <span className="tag border-line bg-ink-700 text-fg-2">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: langColor(repo.primary_language) }}
                      />
                      {repo.primary_language}
                    </span>
                  )}
                </div>
                {repo.description && <p className="mt-1.5 text-[13px] text-fg-2">{repo.description}</p>}
                <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[12px] text-fg-3">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Star size={13} /> {repo.stars ?? 0} stars
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <GitFork size={13} /> {repo.forks ?? 0} forks
                  </span>
                  {repo.size_kb !== undefined && (
                    <span className="tabular-nums">{repo.size_kb.toLocaleString()} KB</span>
                  )}
                </div>
              </div>

              <div className="sm:w-56 shrink-0">
                <label className="label flex items-center gap-1.5" htmlFor="branch-select">
                  <GitBranch size={13} /> Branch
                </label>
                <select
                  id="branch-select"
                  className="input"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                >
                  {(repo.branches?.length ? repo.branches : [branch || 'main']).map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {langEntries.length > 0 && (
              <div>
                <div className="flex h-2 rounded-full overflow-hidden bg-ink-700">
                  {langEntries.map((l, i) => (
                    <div
                      key={l.name}
                      style={{ width: `${Math.max(l.pct, 2)}%`, backgroundColor: langColor(l.name, i) }}
                      title={`${l.name}: ${l.pct}%`}
                    />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-fg-3">
                  {langEntries.map((l, i) => (
                    <span key={l.name} className="inline-flex items-center gap-1.5">
                      <span className="size-2 rounded-full" style={{ backgroundColor: langColor(l.name, i) }} />
                      <span className="text-fg-2">{l.name}</span>
                      <span className="tabular-nums">{l.pct}%</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Step 2: Scope & Agents */}
      {repo && (
        <div className="mt-4 card p-5 space-y-6 anim-rise">
          <div className="flex items-center gap-2 text-[13px] font-medium text-fg">
            <span className="size-5 rounded-full bg-accent-soft text-accent text-[11px] font-semibold grid place-items-center">
              2
            </span>
            Scope &amp; agents
          </div>

          {/* Scope toggle */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <div className="text-[13px] font-medium text-fg">Files to analyse</div>
                {tree && (
                  <div className="text-[12px] text-fg-3 mt-0.5">
                    {tree.analyzable_files} analyzable of {tree.total_files} total files
                    {tree.truncated ? ' (tree truncated by GitHub)' : ''}
                  </div>
                )}
              </div>
              <div className="inline-flex rounded-lg border border-line bg-ink-850 p-0.5">
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`px-3 h-7 rounded-md text-[12.5px] font-medium transition-colors ${
                    scope === 'all' ? 'bg-ink-700 text-fg' : 'text-fg-3 hover:text-fg-2'
                  }`}
                >
                  Entire repository
                </button>
                <button
                  type="button"
                  onClick={() => setScope('selected')}
                  className={`px-3 h-7 rounded-md text-[12.5px] font-medium transition-colors ${
                    scope === 'selected' ? 'bg-ink-700 text-fg' : 'text-fg-3 hover:text-fg-2'
                  }`}
                >
                  Selected files {selectedFiles.size > 0 ? `(${selectedFiles.size})` : ''}
                </button>
              </div>
            </div>

            {treeLoading && (
              <div className="flex items-center gap-2 py-6 text-[13px] text-fg-3">
                <Spinner size={15} /> Loading file tree for <span className="font-mono text-fg-2">{branch}</span>…
              </div>
            )}
            {treeError && <InlineError message={treeError} />}
            {!treeLoading && tree && scope === 'selected' && (
              <div className="rounded-lg border border-line bg-ink-850 max-h-80 overflow-y-auto px-2 py-1">
                <FileTree
                  files={tree.files}
                  selected={selectedFiles}
                  onChange={setSelectedFiles}
                  selectable
                />
              </div>
            )}
          </div>

          {/* Agents */}
          <div>
            <div className="text-[13px] font-medium text-fg mb-2.5">Agents</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {AGENTS.map((a) => {
                const on = agents.has(a.id)
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleAgent(a.id)}
                    aria-pressed={on}
                    className={`flex items-start gap-3 p-3 rounded-lg border text-left transition-colors ${
                      on ? 'border-accent/50 bg-accent-soft/60' : 'border-line bg-ink-850 hover:border-line-2'
                    }`}
                  >
                    <CheckSquare
                      size={16}
                      className={`mt-0.5 shrink-0 ${on ? 'text-accent' : 'text-fg-3'}`}
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-fg">{a.label}</div>
                      <div className="text-[12px] text-fg-3 mt-0.5">{a.desc}</div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {startError && <InlineError message={startError} />}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-line">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={startAnalysis}
              disabled={starting || treeLoading}
            >
              {starting ? (
                <>
                  <Spinner size={15} /> Starting analysis…
                </>
              ) : (
                <>
                  <Play size={15} /> Start analysis
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
