import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Download, FileCode2, ShieldAlert } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Select from '../components/Select'
import StatCard from '../components/StatCard'
import SeverityBadge from '../components/SeverityBadge'
import { VerificationBadge } from '../components/Badges'
import { IssueDetail } from '../components/IssueCard'
import { Drawer } from '../components/Modal'
import { ChartCard, ChartEmpty, axisProps, gridProps, tooltipStyle } from '../components/charts'
import EmptyState, { ErrorState } from '../components/EmptyState'
import { PageLoader } from '../components/Spinner'
import { useAsync } from '../hooks/useAsync'
import { listIssues } from '../api'
import { SEVERITIES, SEVERITY_COLORS, capitalize, downloadBlob } from '../lib/format'

export default function SecurityReports() {
  const { data, error, loading, reload, setData } = useAsync(() => listIssues({ category: 'security' }), [])
  const [cweFilter, setCweFilter] = useState('')
  const [sevScope, setSevScope] = useState('crit_high') // 'crit_high' | 'all'
  const [selected, setSelected] = useState(null)

  const issues = data || []
  const cwes = useMemo(() => {
    const s = new Set()
    for (const i of issues) if (i.cwe) s.add(i.cwe)
    return Array.from(s).sort()
  }, [issues])

  const filtered = useMemo(
    () => (cweFilter ? issues.filter((i) => i.cwe === cweFilter) : issues),
    [issues, cweFilter],
  )

  const sevData = useMemo(
    () =>
      SEVERITIES.map((sev) => ({
        key: sev,
        severity: capitalize(sev),
        count: filtered.filter((i) => i.severity === sev).length,
      })),
    [filtered],
  )

  const effectiveScope = cweFilter ? 'all' : sevScope
  const visibleIssues = useMemo(
    () =>
      effectiveScope === 'all'
        ? filtered
        : filtered.filter((i) => i.severity === 'critical' || i.severity === 'high'),
    [filtered, effectiveScope],
  )

  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = [
      ['Severity', 'Title', 'Repository', 'File', 'Line', 'CWE', 'Status', 'Source'].join(','),
      ...filtered.map((i) =>
        [i.severity, i.title, i.repository_name, i.file_path, i.line_number ?? '', i.cwe ?? '', i.verification_status, i.source]
          .map(esc)
          .join(','),
      ),
    ]
    downloadBlob(rows.join('\n'), 'repowatch-security-report.csv', 'text/csv;charset=utf-8')
  }

  const exportMarkdown = () => {
    const lines = [
      '# RepoWatch Security Report',
      '',
      `Total findings: **${filtered.length}**`,
      '',
      '| Severity | Finding | Repository | Location | CWE | Status |',
      '| --- | --- | --- | --- | --- | --- |',
      ...filtered.map((i) => {
        const loc = i.line_number ? `${i.file_path}:${i.line_number}` : i.file_path
        const safe = (v) => String(v ?? '—').replace(/\|/g, '\\|')
        return `| ${safe(i.severity.toUpperCase())} | ${safe(i.title)} | ${safe(i.repository_name)} | \`${safe(loc)}\` | ${safe(i.cwe)} | ${safe(i.verification_status)} |`
      }),
      '',
    ]
    downloadBlob(lines.join('\n'), 'repowatch-security-report.md', 'text/markdown;charset=utf-8')
  }

  const repoCounts = useMemo(() => {
    const map = new Map()
    for (const i of filtered) {
      const name = i.repository_name || `Repository #${i.repository_id}`
      const cur = map.get(name) || { name, total: 0, critical: 0, high: 0 }
      cur.total += 1
      if (i.severity === 'critical') cur.critical += 1
      if (i.severity === 'high') cur.high += 1
      map.set(name, cur)
    }
    return Array.from(map.values()).sort((a, b) => b.critical - a.critical || b.total - a.total)
  }, [filtered])

  const handleUpdated = (updated) => {
    setData((prev) => (prev || []).map((it) => (it.id === updated.id ? updated : it)))
    setSelected(updated)
  }

  if (loading && !data) return <PageLoader label="Loading security report…" />

  const header = (
    <PageHeader
      title="Security reports"
      description="Security findings across all analysed repositories, grouped by severity and CWE"
      actions={
        issues.length > 0 && (
          <div className="flex items-center gap-2">
            {cwes.length > 0 && (
              <Select
                value={cweFilter}
                onChange={(val) => setCweFilter(val)}
                ariaLabel="Filter by CWE"
                className="min-w-[140px]"
                buttonClassName="h-8 text-[12.5px]"
                options={[
                  { value: '', label: 'All CWEs' },
                  ...cwes.map((c) => ({ value: c, label: c })),
                ]}
              />
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportMarkdown}>
              <Download size={13} strokeWidth={1.5} /> Export MD
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
              <Download size={13} strokeWidth={1.5} /> Export CSV
            </button>
          </div>
        )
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

  if (!issues.length) {
    return (
      <div className="anim-rise">
        {header}
        <div className="card">
          <EmptyState
            icon={ShieldAlert}
            title="No security findings yet"
            description="Run an analysis with the Security analysis agent enabled to populate this report."
          >
            <Link to="/app/analyze" className="btn btn-primary">
              New analysis
            </Link>
          </EmptyState>
        </div>
      </div>
    )
  }

  const critCount = sevData.find((d) => d.key === 'critical')?.count || 0
  const highCount = sevData.find((d) => d.key === 'high')?.count || 0

  return (
    <div className="anim-rise space-y-4">
      {header}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 anim-stagger">
        <StatCard label="Total security issues" value={filtered.length} icon={ShieldAlert} />
        <StatCard
          label="Critical"
          value={critCount}
          valueClass={critCount ? 'text-sev-critical' : ''}
        />
        <StatCard
          label="High"
          value={highCount}
          valueClass={highCount ? 'text-sev-high' : ''}
        />
        <StatCard label="Affected repositories" value={repoCounts.length} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard title="Severity breakdown" description="All security findings" className="lg:col-span-2">
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sevData} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="severity" {...axisProps} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="count" name="Findings" radius={[4, 4, 0, 0]} barSize={32}>
                  {sevData.map((d) => (
                    <Cell key={d.key} fill={SEVERITY_COLORS[d.key]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="By repository" description="Security findings per repo">
          {repoCounts.length ? (
            <ul className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
              {repoCounts.map((r) => (
                <li key={r.name} className="flex items-center justify-between gap-2 text-[13px] py-1 border-b border-line last:border-b-0">
                  <span className="truncate text-fg font-medium">{r.name}</span>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums text-[12px]">
                    {r.critical > 0 && <span className="text-sev-critical">{r.critical} crit</span>}
                    {r.high > 0 && <span className="text-sev-high">{r.high} high</span>}
                    <span className="px-1.5 py-0.5 rounded bg-ink-700 text-fg-2">{r.total}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <ChartEmpty />
          )}
        </ChartCard>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 min-h-12 border-b border-line">
          <h3 className="text-[14px] font-medium">
            {effectiveScope === 'all' ? 'All security findings' : 'Critical & high security findings'}
          </h3>
          <div className="flex items-center gap-3">
            {!cweFilter && (
              <div className="inline-flex rounded-full border border-white/10 bg-[#050506] p-0.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => setSevScope('crit_high')}
                  className={`px-2.5 py-1 rounded-full transition-colors ${
                    sevScope === 'crit_high' ? 'bg-[#222228] text-white' : 'text-fg-3 hover:text-fg-2'
                  }`}
                >
                  Crit &amp; High
                </button>
                <button
                  type="button"
                  onClick={() => setSevScope('all')}
                  className={`px-2.5 py-1 rounded-full transition-colors ${
                    sevScope === 'all' ? 'bg-[#222228] text-white' : 'text-fg-3 hover:text-fg-2'
                  }`}
                >
                  All
                </button>
              </div>
            )}
            <span className="text-[12px] text-fg-3 tabular-nums">{visibleIssues.length} findings</span>
          </div>
        </div>
        {visibleIssues.length ? (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Finding</th>
                  <th>Repository</th>
                  <th>CWE</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleIssues.map((issue) => (
                  <tr
                    key={issue.id}
                    className="row-link"
                    onClick={() => setSelected(issue)}
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setSelected(issue)}
                  >
                    <td>
                      <SeverityBadge severity={issue.severity} />
                    </td>
                    <td className="max-w-[360px]">
                      <div className="font-medium text-fg truncate">{issue.title}</div>
                      <div className="inline-flex items-center gap-1 font-mono text-[11.5px] text-fg-3 mt-0.5">
                        <FileCode2 size={11} />
                        <span className="truncate max-w-[280px]">
                          {issue.file_path}
                          {issue.line_number ? `:${issue.line_number}` : ''}
                        </span>
                      </div>
                    </td>
                    <td className="text-fg-2 max-w-[180px] truncate">{issue.repository_name || '—'}</td>
                    <td className="font-mono text-[12px] text-fg-2">{issue.cwe || '—'}</td>
                    <td>
                      <VerificationBadge status={issue.verification_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 py-8 text-center text-[13px] text-fg-3">
            {effectiveScope === 'all'
              ? 'No security findings match the selected CWE.'
              : 'No critical or high severity security findings.'}
          </div>
        )}
      </div>

      <Drawer open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.title || ''}>
        {selected && <IssueDetail issue={selected} onUpdated={handleUpdated} />}
      </Drawer>
    </div>
  )
}
