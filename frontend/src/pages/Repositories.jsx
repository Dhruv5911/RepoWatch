import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ExternalLink, FlaskConical, FolderGit2, Plus, RefreshCw, Trash2 } from 'lucide-react'
import PageHeader from '../components/PageHeader'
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

  const repos = data || []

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
      {deleteError && (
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
                {repos.map((r) => {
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
