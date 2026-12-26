import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ExternalLink, FlaskConical, FolderGit2, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Select from '../components/Select'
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
  const { data, error, loading, reload, setData } = useAsync(listRepositories, [])
  const [target, setTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState('recent')

  const repos = data || []
  const filteredRepos = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched = q
      ? repos.filter(
          (r) =>
            r.repository_name?.toLowerCase().includes(q) ||
            r.primary_language?.toLowerCase().includes(q),
        )
      : repos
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
  }, [repos, query, sortBy])

  if (loading && !data) return <PageLoader label="Loading repositories…" />

  const header = (
    <PageHeader
      title="Repositories"
      description="Repositories you have analysed, with their latest scan status and score"
      actions={
        <>
          <DemoButton />
          <Link to="/app/analyze" className="btn btn-primary">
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

  return (
    <div className="anim-rise">
      {header}
      {deleteError && !target && (
        <div className="mb-4">
          <InlineError message={deleteError} />
        </div>
      )}

      {!repos.length ? (
        <div className="card">
          <EmptyState
            icon={FolderGit2}
            title="No repositories yet"
            description="Inspect a GitHub repository URL to run your first analysis, or try the bundled demo project."
          >
            <Link to="/app/analyze" className="btn btn-primary">
              <Plus size={15} /> Analyse a repository
            </Link>
            <DemoButton label="Run demo analysis" />
          </EmptyState>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="card p-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search repositories or language…"
                aria-label="Search repositories"
                className="input pl-8 h-9 text-[12.5px]"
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
            {query && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery('')}>
                Clear
              </button>
            )}
            <span className="ml-auto text-[12px] text-fg-3 tabular-nums px-1">
              {filteredRepos.length} {filteredRepos.length === 1 ? 'repository' : 'repositories'}
            </span>
          </div>

          {!filteredRepos.length ? (
            <div className="card">
              <EmptyState
                icon={FolderGit2}
                title="No matching repositories"
                description="Try clearing your search query to see all analysed repositories."
              >
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQuery('')}>
                  Clear search
                </button>
              </EmptyState>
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
                      onClick={() => last && navigate(`/app/analyses/${last.id}`)}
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
