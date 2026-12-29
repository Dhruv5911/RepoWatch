import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FileCode2, Search, ShieldCheck } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Select from '../components/Select'
import FilterChips from '../components/FilterChips'
import SeverityBadge from '../components/SeverityBadge'
import { CategoryTag, SourceBadge, VerificationBadge } from '../components/Badges'
import { IssueDetail } from '../components/IssueCard'
import { Drawer } from '../components/Modal'
import EmptyState, { ErrorState, InlineError } from '../components/EmptyState'
import { PageLoader } from '../components/Spinner'
import { useAsync } from '../hooks/useAsync'
import { bulkUpdateIssues, listIssues, listRepositories } from '../api'
import { errorMessage } from '../api/client'
import { CATEGORIES, SEVERITIES, VERIFICATION, VERIFICATION_LABELS, capitalize } from '../lib/format'

export default function CodeReviews() {
  const [searchParams] = useSearchParams()
  const [severity, setSeverity] = useState('')
  const [category, setCategory] = useState('')
  const [language, setLanguage] = useState('')
  const [repositoryId, setRepositoryId] = useState('')
  const [verificationStatus, setVerificationStatus] = useState('')
  const [query, setQuery] = useState(() => searchParams.get('q') || '')

  useEffect(() => {
    const qParam = searchParams.get('q')
    if (qParam !== null) {
      setQuery(qParam)
    }
  }, [searchParams])
  const [knownLanguages, setKnownLanguages] = useState([])
  const [selectedIds, setSelectedIds] = useState([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkError, setBulkError] = useState('')
  const [selected, setSelected] = useState(null)

  const reposRes = useAsync(listRepositories, [])
  const issuesRes = useAsync(
    () =>
      listIssues({
        severity,
        category,
        language,
        repository_id: repositoryId,
        verification_status: verificationStatus,
      }),
    [severity, category, language, repositoryId, verificationStatus],
  )

  const repos = reposRes.data || []
  const rawIssues = issuesRes.data || []
  const issues = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rawIssues
    return rawIssues.filter(
      (i) =>
        i.title?.toLowerCase().includes(q) ||
        i.file_path?.toLowerCase().includes(q) ||
        i.cwe?.toLowerCase().includes(q),
    )
  }, [rawIssues, query])

  useEffect(() => {
    if (!rawIssues.length) return
    setKnownLanguages((prev) => {
      const next = new Set(prev)
      for (const i of rawIssues) if (i.language) next.add(i.language)
      return next.size === prev.length ? prev : Array.from(next).sort()
    })
  }, [rawIssues])

  // Clear hidden selections whenever filters change
  useEffect(() => {
    setSelectedIds([])
    setBulkError('')
  }, [severity, category, language, repositoryId, verificationStatus, query])

  const languages = useMemo(() => {
    const s = new Set(knownLanguages)
    for (const i of issues) if (i.language) s.add(i.language)
    if (language) s.add(language)
    return Array.from(s).sort()
  }, [knownLanguages, issues, language])

  const handleUpdated = (updated) => {
    issuesRes.setData((prev) => (prev || []).map((it) => (it.id === updated.id ? updated : it)))
    setSelected(updated)
  }

  const toggleSelect = (id, e) => {
    e.stopPropagation()
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const toggleAll = () => {
    const visibleIds = issues.map((i) => i.id)
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id))
    setSelectedIds(allSelected ? [] : visibleIds)
  }

  const runBulk = async (status) => {
    if (!selectedIds.length) return
    setBulkBusy(true)
    setBulkError('')
    try {
      await bulkUpdateIssues(selectedIds, status)
      const idSet = new Set(selectedIds)
      issuesRes.setData((prev) => (prev || []).map((it) => (idSet.has(it.id) ? { ...it, verification_status: status } : it)))
      setSelected((prev) => (prev && idSet.has(prev.id) ? { ...prev, verification_status: status } : prev))
      setSelectedIds([])
    } catch (e) {
      setBulkError(errorMessage(e, 'Bulk update failed'))
    } finally {
      setBulkBusy(false)
    }
  }

  const hasFilters = Boolean(severity || category || language || repositoryId || verificationStatus || query)

  const activeChip = verificationStatus === 'unverified' && !severity
    ? 'unverified'
    : severity || 'all'

  const handleChipChange = (chipId) => {
    if (chipId === 'all') {
      setSeverity('')
      setVerificationStatus('')
    } else if (chipId === 'unverified') {
      setSeverity('')
      setVerificationStatus('unverified')
    } else {
      setVerificationStatus('')
      setSeverity(chipId)
    }
  }

  return (
    <div className="anim-rise space-y-4">
      <PageHeader
        title="Code reviews"
        description="Cross-repository issue explorer. Click any finding to inspect the diff, explanation, and verify status."
      />

      <FilterChips
        active={activeChip}
        onChange={handleChipChange}
        chips={[
          { id: 'all', label: 'All findings' },
          { id: 'critical', label: 'Critical' },
          { id: 'high', label: 'High' },
          { id: 'medium', label: 'Medium' },
          { id: 'low', label: 'Low' },
          { id: 'unverified', label: 'Unverified' },
        ]}
      />

      {/* Filter bar */}
      <div className="card p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label="Search issues"
            className="input pl-8 h-8 text-[12.5px]"
          />
        </div>
        <Select
          value={repositoryId}
          onChange={(val) => setRepositoryId(val)}
          ariaLabel="Filter by repository"
          className="min-w-[180px]"
          options={[
            { value: '', label: 'All repositories' },
            ...repos.map((r) => ({ value: String(r.id), label: r.repository_name })),
          ]}
        />
        <Select
          value={severity}
          onChange={(val) => setSeverity(val)}
          ariaLabel="Filter by severity"
          className="min-w-[140px]"
          options={[
            { value: '', label: 'All severities' },
            ...SEVERITIES.map((s) => ({ value: s, label: capitalize(s) })),
          ]}
        />
        <Select
          value={category}
          onChange={(val) => setCategory(val)}
          ariaLabel="Filter by category"
          className="min-w-[150px]"
          options={[
            { value: '', label: 'All categories' },
            ...CATEGORIES.map((c) => ({ value: c, label: capitalize(c) })),
          ]}
        />
        <Select
          value={language}
          onChange={(val) => setLanguage(val)}
          ariaLabel="Filter by language"
          className="min-w-[140px]"
          options={[
            { value: '', label: 'All languages' },
            ...languages.map((l) => ({ value: l, label: l })),
          ]}
        />
        <Select
          value={verificationStatus}
          onChange={(val) => setVerificationStatus(val)}
          ariaLabel="Filter by status"
          className="min-w-[150px]"
          options={[
            { value: '', label: 'All statuses' },
            ...VERIFICATION.map((v) => ({ value: v, label: VERIFICATION_LABELS[v] })),
          ]}
        />
        {hasFilters && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setQuery('')
              setSeverity('')
              setCategory('')
              setLanguage('')
              setRepositoryId('')
              setVerificationStatus('')
            }}
          >
            Clear filters
          </button>
        )}
        <span className="ml-auto text-[12px] text-fg-3 tabular-nums px-1">
          {issues.length} {issues.length === 1 ? 'finding' : 'findings'}
        </span>
      </div>

      {issuesRes.loading && !issuesRes.data ? (
        <PageLoader label="Loading findings…" />
      ) : issuesRes.error ? (
        <ErrorState message={issuesRes.error} onRetry={issuesRes.reload} />
      ) : !issues.length ? (
        <div className="card">
          <EmptyState
            icon={ShieldCheck}
            title={hasFilters ? 'No matching findings' : 'No findings yet'}
            description={
              hasFilters
                ? 'Try broadening your filters to see issues across repositories.'
                : 'Run an analysis on a repository to populate the code review queue.'
            }
          >
            {!hasFilters && (
              <Link to="/app/analyze" className="btn btn-primary">
                New analysis
              </Link>
            )}
          </EmptyState>
        </div>
      ) : (
        <div className="space-y-3">
          {bulkError && <InlineError message={bulkError} />}
          {selectedIds.length > 0 && (
            <div className="card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-accent/35 bg-accent-soft/40">
              <span className="text-[13px] font-medium text-fg tabular-nums">
                {selectedIds.length} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn btn-secondary btn-sm" disabled={bulkBusy} onClick={() => runBulk('confirmed')}>
                  Confirm
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={bulkBusy} onClick={() => runBulk('false_positive')}>
                  False positive
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={bulkBusy} onClick={() => runBulk('fixed')}>
                  Mark fixed
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={bulkBusy} onClick={() => setSelectedIds([])}>
                  Clear
                </button>
              </div>
            </div>
          )}
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible issues"
                      checked={issues.length > 0 && issues.every((i) => selectedIds.includes(i.id))}
                      onChange={toggleAll}
                      className="rounded border-line-2 bg-ink-850 accent-accent"
                    />
                  </th>
                  <th>Severity</th>
                  <th>Finding</th>
                  <th>Repository</th>
                  <th>Category</th>
                  <th>Source</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((issue) => (
                  <tr
                    key={issue.id}
                    className="row-link"
                    onClick={() => setSelected(issue)}
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setSelected(issue)}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${issue.title}`}
                        checked={selectedIds.includes(issue.id)}
                        onChange={(e) => toggleSelect(issue.id, e)}
                        className="rounded border-line-2 bg-ink-850 accent-accent"
                      />
                    </td>
                    <td>
                      <SeverityBadge severity={issue.severity} />
                    </td>
                    <td className="max-w-[340px]">
                      <div className="font-medium text-fg truncate">{issue.title}</div>
                      <div className="inline-flex items-center gap-1 font-mono text-[11.5px] text-fg-3 mt-0.5">
                        <FileCode2 size={11} />
                        <span className="truncate max-w-[260px]">
                          {issue.file_path}
                          {issue.line_number ? `:${issue.line_number}` : ''}
                        </span>
                      </div>
                    </td>
                    <td className="text-fg-2 max-w-[180px] truncate">{issue.repository_name || '—'}</td>
                    <td>
                      <CategoryTag category={issue.category} />
                    </td>
                    <td>
                      <SourceBadge source={issue.source} agent={issue.agent} />
                    </td>
                    <td>
                      <VerificationBadge status={issue.verification_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.title}` : ''}
      >
        {selected && <IssueDetail issue={selected} onUpdated={handleUpdated} />}
      </Drawer>
    </div>
  )
}
