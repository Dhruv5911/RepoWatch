import { useNavigate } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { ModeBadge, StatusBadge } from './Badges'
import { formatScore, scoreTone, timeAgo } from '../lib/format'

export default function AnalysesTable({ analyses }) {
  const navigate = useNavigate()
  if (!analyses.length) return <div className="px-5 py-8 text-center text-[13px] text-fg-3">No analyses yet.</div>
  return (
    <div className="overflow-x-auto">
      <table className="table-base">
        <thead>
          <tr>
            <th>Repository</th>
            <th>Branch</th>
            <th>Status</th>
            <th>Mode</th>
            <th className="text-right">Issues</th>
            <th className="text-right">Score</th>
            <th className="text-right">Started</th>
            <th className="w-8" aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {analyses.map((a) => (
            <tr
              key={a.id}
              className="row-link group"
              aria-label={`Open analysis ${a.id} for ${a.repository_name}`}
              onClick={() => navigate(`/app/analyses/${a.id}`)}
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/analyses/${a.id}`)}
            >
              <td className="font-medium text-fg max-w-[280px] truncate">{a.repository_name}</td>
              <td className="font-mono text-[12px] text-fg-2">{a.branch || '—'}</td>
              <td>
                <StatusBadge status={a.status} />
                {['queued', 'fetching', 'analyzing'].includes(a.status) && (
                  <span className="ml-2 text-[12px] text-fg-3 tabular-nums">{a.progress ?? 0}%</span>
                )}
              </td>
              <td>
                <ModeBadge mode={a.mode} />
              </td>
              <td className="text-right tabular-nums">{a.status === 'completed' ? a.total_issues : '—'}</td>
              <td className={`text-right tabular-nums font-medium ${scoreTone(a.quality_score)}`}>
                {formatScore(a.quality_score)}
              </td>
              <td className="text-right text-fg-3 text-[12px] whitespace-nowrap">{timeAgo(a.created_at)}</td>
              <td className="text-right">
                <ArrowUpRight
                  size={14}
                  className="inline text-fg-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
                  aria-hidden="true"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
