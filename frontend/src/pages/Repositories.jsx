import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ExternalLink,
  FlaskConical,
  FolderGit2,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Select from '../components/Select'
import FilterChips from '../components/FilterChips'
import RepoCard from '../components/RepoCard'
import EmptyState, { ErrorState, InlineError } from '../components/EmptyState'
import { PageLoader } from '../components/Spinner'
import { ModeBadge, StatusBadge } from '../components/Badges'
import { ConfirmDialog } from '../components/Modal'
import { DemoButton } from './Overview'
import { useAsync } from '../hooks/useAsync'
import { deleteRepository, listRepositories } from '../api'
import { errorMessage } from '../api/client'
import { formatScore, langColor, scoreTone, timeAgo } from '../lib/format'

export default function Repositories() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data, error, loading, reload, setData } = useAsync(listRepositories, [])
  const [target, setTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [query, setQuery] = useState(() => searchParams.get('q') || '')
  const [chip, setChip] = useState('all')
  const [sortBy, setSortBy] = useState('recent')
  const [viewMode, setViewMode] = useState('grid') // 'grid' | 'table'

  // Sync ?q= from header global search bar
  useEffect(() => {
    const qParam = searchParams.get('q')
    if (qParam !== null) {
      setQuery(qParam)
    }
  }, [searchParams])

  const repos = data || []

  const chips = useMemo(() => {
    const base = [
      { id: 'all', label: 'All', count: repos.length },
      { id: 'ai', label: 'AI + static' },
      { id: 'static_only', label: 'Static only' },
      { id: 'healthy', label: 'Healthy 80+' },
      { id: 'attention', label: 'Needs attention' },
    ]
    const langs = new Set()
    for (const r of repos) if (r.primary_language) langs.add(r.primary_language)
    for (const l of Array.from(langs).sort()) {
      base.push({ id: `lang:${l}`, label: l })
    }
    return base
  }, [repos])

  const filteredRepos = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched = repos.filter((r) => {
      if (q) {
        const hit =
          r.repository_name?.toLowerCase().includes(q) ||
          r.primary_language?.toLowerCase().includes(q)
        if (!hit) return false
      }
      const last = r.last_analysis
      if (chip === 'ai' && last?.mode !== 'ai') return false
      if (chip === 'static_only' && last?.mode !== 'static_only') return false
      if (chip === 'healthy' && !((last?.quality_score ?? -1) >= 80)) return false
      if (chip === 'attention' && !(last?.quality_score !== null && last?.quality_score !== undefined && last.quality_score < 60)) {
        return false
      }
      if (chip.startsWith('lang:') && r.primary_language !== chip.slice(5)) return false
      return true
    })
    return [...matched].sort((a, b) => {
      if (sortBy === 'name') {
        return (a.repository_name || '').localeCompare(b.repository_name || '')
      }
      if (sortBy === 'score_desc') {
        return (b.last_analysis?.quality_score ?? -1) - (a.last_analysis?.quality_score ?? -1)
      }
      if (sortBy === 'score_asc') {
        return (a.last_analysis?.quality_score ?? 999) - (b.last_analysis?.quality_score ?? 999)
      }
      const ta = new Date(a.last_analysis?.created_at || a.created_at || 0).getTime()
      const tb = new Date(b.last_analysis?.created_at || b.created_at || 0).getTime()
      return tb - ta
    })
  }, [repos, query, chip, sortBy])

  const clearFilters = () => {
    setQuery('')
    setChip('all')
    if (searchParams.has('q')) {
      searchParams.delete('q')
      setSearchParams(searchParams, { replace: true })
    }
  }

  if (loading && !data) return <PageLoader label="Loading repositories…" />

  const header = (
    <PageHeader
      title="Repositories"
      description="Your analysed GitHub repositories with live quality scores and status previews"
      actions={
        <>
          <DemoButton className="btn-secondary rounded-full" />
          <Link to="/app/analyze" className="btn btn-primary rounded-full">
            <Plus size={15} /> New analysis
          </Link>
        </>
      }
    />
  )

  if (error) {
    return (
      <>
        {header}
        <ErrorState message={error} onRetry={reload} />
      </>
    )
  }

  const confirmDelete = async () => {
    if (!target) return
    setDeleting(true)
    setDeleteError('')
    try {
      await deleteRepository(target.id)
      setData((prev) => (prev || []).filter((r) => r.id !== target.id))
      setTarget(null)
    } catch (e) {
      setDeleteError(errorMessage(e, 'Could not delete repository'))
    } finally {
      setDeleting(false)
    }
  }

  const openRepo = (r) => {
    if (r.last_analysis) navigate(`/app/analyses/${r.last_analysis.id}`)
    else if (!r.is_demo && r.github_url) navigate(`/app/analyze?url=${encodeURIComponent(r.github_url)}`)
  }

  return (
    <div className="anim-rise space-y-4">
      {header}
      {deleteError && !target && <InlineError message={deleteError} />}

      {!repos.length ? (
        <div className="card">
          <EmptyState
            icon={FolderGit2}
            title="No repositories yet"
            description="Inspect a GitHub repository URL to run your first analysis, or try the bundled demo project."
          >
            <Link to="/app/analyze" className="btn btn-primary rounded-full">
              <Plus size={15} /> Analyse a repository
            </Link>
            <DemoButton className="btn-secondary rounded-full" label="Run demo analysis" />
          </EmptyState>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Horizontal scrollable category chip bar */}
          <FilterChips
            chips={chips}
            active={chip}
            onChange={setChip}
            leadingAction={
              <Link
                to="/app/analyze"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[13px] text-fg transition-colors whitespace-nowrap"
              >
                <Plus size={14} className="text-accent" /> Add repo
              </Link>
            }
          />

          {/* Compact toolbar: search + sort + grid/table toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-3 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter repositories…"
                aria-label="Filter repositories"
                className="input pl-8 h-9 rounded-full text-[12.5px]"
              />
            </div>

            <Select
              value={sortBy}
              onChange={(val) => setSortBy(val)}
              ariaLabel="Sort repositories"
              className="min-w-[170px]"
              options={[
                { value: 'recent', label: 'Sort: Most recent' },
                { value: 'score_desc', label: 'Sort: Highest score' },
                { value: 'score_asc', label: 'Sort: Lowest score' },
                { value: 'name', label: 'Sort: Name (A–Z)' },
              ]}
            />

            {(query || chip !== 'all') && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                Clear
              </button>
            )}

            <div className="ml-auto flex items-center gap-2.5">
              <span className="text-[12px] text-fg-3 tabular-nums">
                {filteredRepos.length} {filteredRepos.length === 1 ? 'repo' : 'repos'}
              </span>
              <div className="inline-flex rounded-full border border-white/10 bg-[#0A0A0D] p-0.5" role="group" aria-label="View layout">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-pressed={viewMode === 'grid'}
                  title="Card grid view"
                  className={`grid place-items-center size-7 rounded-full transition-colors ${
                    viewMode === 'grid' ? 'bg-white/[0.15] text-white' : 'text-fg-3 hover:text-fg-2'
                  }`}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-pressed={viewMode === 'table'}
                  title="Table view"
                  className={`grid place-items-center size-7 rounded-full transition-colors ${
                    viewMode === 'table' ? 'bg-white/[0.15] text-white' : 'text-fg-3 hover:text-fg-2'
                  }`}
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>

          {!filteredRepos.length ? (
            <div className="card">
              <EmptyState
                icon={FolderGit2}
                title="No matching repositories"
                description="Try clearing your search query or switching filter chips."
              >
                <button type="button" className="btn btn-secondary btn-sm rounded-full" onClick={clearFilters}>
                  Clear filters
                </button>
              </EmptyState>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-5 gap-y-7 pt-2">
              {filteredRepos.map((r) => (
                <RepoCard
                  key={r.id}
                  repo={r}
                  onOpen={openRepo}
                  onReanalyze={(repo) => navigate(`/app/analyze?url=${encodeURIComponent(repo.github_url)}`)}
                  onAskAi={(repo) => navigate(`/app/assistant?repo=${encodeURIComponent(repo.id)}`)}
                  onDelete={(repo) => {
                    setDeleteError('')
                    setTarget(repo)
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Repository</th>
                      <th>Language</th>
                      <th>Analyses</th>
                      <th>Last status</th>
                      <th>Mode</th>
                      <th className="text-right">Score</th>
                      <th className="text-right">Last run</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRepos.map((r) => {
                      const last = r.last_analysis
                      return (
                        <tr
                          key={r.id}
                          className={last ? 'row-link' : ''}
                          onClick={() => openRepo(r)}
                        >
                          <td className="max-w-[280px]">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-medium text-fg truncate">{r.repository_name}</span>
                              {r.is_demo && (
                                <span className="tag border-sev-medium/35 bg-sev-medium/10 text-sev-medium">
                                  <FlaskConical size={11} /> Demo
                                </span>
                              )}
                            </div>
                            {r.github_url && !r.is_demo && (
                              <a
                                href={r.github_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-[11.5px] text-fg-3 hover:text-accent mt-0.5"
                              >
                                GitHub <ExternalLink size={10} />
                              </a>
                            )}
                          </td>
                          <td>
                            {r.primary_language ? (
                              <span className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-2">
                                <span
                                  className="size-2 rounded-full"
                                  style={{ backgroundColor: langColor(r.primary_language) }}
                                />
                                {r.primary_language}
                              </span>
                            ) : (
                              <span className="text-fg-3">—</span>
                            )}
                          </td>
                          <td className="tabular-nums text-fg-2">{r.analysis_count ?? 0}</td>
                          <td>{last ? <StatusBadge status={last.status} /> : <span className="text-fg-3">—</span>}</td>
                          <td>{last ? <ModeBadge mode={last.mode} /> : <span className="text-fg-3">—</span>}</td>
                          <td className={`text-right tabular-nums font-medium ${scoreTone(last?.quality_score)}`}>
                            {formatScore(last?.quality_score)}
                          </td>
                          <td className="text-right text-[12px] text-fg-3 whitespace-nowrap">
                            {last ? timeAgo(last.created_at) : timeAgo(r.created_at)}
                          </td>
                          <td className="text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1">
                              {!r.is_demo && r.github_url && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  title="Re-analyse repository"
                                  onClick={() => navigate(`/app/analyze?url=${encodeURIComponent(r.github_url)}`)}
                                >
                                  <RefreshCw size={13} /> Re-analyse
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm px-2 text-fg-3 hover:text-[#ff8a8d]"
                                title="Delete repository"
                                aria-label={`Delete ${r.repository_name}`}
                                onClick={() => {
                                  setDeleteError('')
                                  setTarget(r)
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(target)}
        title="Delete repository?"
        message={
          target ? (
            <div className="space-y-3">
              <p>
                This will permanently delete &quot;{target.repository_name}&quot; along with all of its analyses,
                issues, and generated tests.
              </p>
              {deleteError && <InlineError message={deleteError} />}
            </div>
          ) : (
            ''
          )
        }
        confirmLabel="Delete repository"
        busy={deleting}
        onCancel={() => {
          if (!deleting) {
            setTarget(null)
            setDeleteError('')
          }
        }}
        onConfirm={confirmDelete}
      />
    </div>
  )
}
