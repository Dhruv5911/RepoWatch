import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bot, Check, ChevronRight, FileCode2, Wrench, XCircle } from 'lucide-react'
import SeverityBadge from './SeverityBadge'
import CodeBlock, { CopyButton } from './CodeBlock'
import Markdown from './Markdown'
import { CategoryTag, SourceBadge, Tag, VerificationBadge } from './Badges'
import { updateIssue } from '../api'
import { errorMessage } from '../api/client'

function Section({ title, children, aside }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-[12px] font-medium text-fg-3">{title}</h4>
        {aside}
      </div>
      {children}
    </div>
  )
}

/** Full detail of an issue: explanation, code, fix, verification actions. */
export function IssueDetail({ issue, onUpdated, onViewFile }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')

  const setStatus = async (status) => {
    const next = issue.verification_status === status ? 'unverified' : status
    setBusy(status)
    setError('')
    try {
      const updated = await updateIssue(issue.id, next)
      onUpdated?.(updated)
    } catch (e) {
      setError(errorMessage(e, 'Could not update issue'))
    } finally {
      setBusy(null)
    }
  }

  const isAi = issue.source === 'ai' || issue.ai_generated
  const patchText = issue.patch || issue.fixed_code || ''
  const conf = typeof issue.confidence === 'number' ? Math.round(issue.confidence * 100) : null

  const actions = [
    { id: 'confirmed', label: 'Confirm', icon: Check },
    { id: 'false_positive', label: 'False positive', icon: XCircle },
    { id: 'fixed', label: 'Mark fixed', icon: Wrench },
  ]

  const askPrompt = `How should I fix "${issue.title}" in ${issue.file_path}${issue.line_number ? `:${issue.line_number}` : ''}${issue.cwe ? ` (${issue.cwe})` : ''}?`
  const askHref = issue.repository_id
    ? `/app/assistant?repo=${encodeURIComponent(issue.repository_id)}${issue.analysis_id ? `&analysis=${encodeURIComponent(issue.analysis_id)}` : ''}&prompt=${encodeURIComponent(askPrompt)}`
    : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <SeverityBadge severity={issue.severity} />
        <CategoryTag category={issue.category} />
        <SourceBadge source={issue.source} agent={issue.agent} />
        {issue.cwe && <Tag className="font-mono">{issue.cwe}</Tag>}
        {issue.language && <Tag>{issue.language}</Tag>}
        <VerificationBadge status={issue.verification_status} />
        {conf !== null && (
          <span className="tag border-line bg-transparent text-fg-3 tabular-nums" title="Model-reported confidence">
            {conf}% confidence
          </span>
        )}
      </div>

      {isAi && (
        <div className="flex items-start gap-2.5 rounded-lg border border-ai/25 bg-ai-soft px-3 py-2.5 text-[12.5px] text-fg-2">
          <Bot size={15} className="text-ai mt-0.5 shrink-0" />
          <span>
            <span className="text-fg font-medium">AI-generated — requires human verification.</span> Treat this finding
            and its fix as a suggestion until a reviewer confirms it.
          </span>
        </div>
      )}

      {issue.description && (
        <Section title="Explanation">
          <Markdown text={issue.description} />
        </Section>
      )}

      {issue.code_snippet && (
        <Section
          title="Original code"
          aside={
            onViewFile && (
              <button
                type="button"
                className="text-[12px] text-accent hover:underline"
                onClick={() => onViewFile(issue.file_path, issue.line_number)}
              >
                View full file
              </button>
            )
          }
        >
          <CodeBlock
            code={issue.code_snippet}
            startLine={issue.line_number || 1}
            title={`${issue.file_path}${issue.line_number ? `:${issue.line_number}` : ''}`}
            language={issue.language}
          />
        </Section>
      )}

      {issue.suggested_fix && (
        <Section title="Suggested fix">
          <Markdown text={issue.suggested_fix} />
        </Section>
      )}

      {issue.fixed_code && (
        <Section title="Fixed code">
          <CodeBlock code={issue.fixed_code} startLine={issue.line_number || 1} language={issue.language} title="Proposed" />
        </Section>
      )}

      {issue.patch && (
        <Section title="Patch (unified diff)">
          <CodeBlock code={issue.patch} diff title="patch.diff" copyLabel="Copy diff" />
        </Section>
      )}

      <div className="rounded-lg border border-line bg-ink-850 p-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {actions.map((a) => {
              const on = issue.verification_status === a.id
              const Icon = a.icon
              return (
                <button
                  key={a.id}
                  className={`btn btn-sm ${on ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setStatus(a.id)}
                  disabled={busy !== null}
                  aria-pressed={on}
                  title={on ? 'Click again to reset to unverified' : undefined}
                >
                  <Icon size={14} strokeWidth={1.75} />
                  {busy === a.id ? 'Saving…' : a.label}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {askHref && (
              <Link to={askHref} className="btn btn-secondary btn-sm">
                <Bot size={14} strokeWidth={1.6} className="text-accent" />
                Ask AI
              </Link>
            )}
            {patchText && (
              <CopyButton
                text={patchText}
                label={issue.patch ? 'Copy patch' : 'Copy fixed code'}
                className="btn-secondary !text-fg"
              />
            )}
          </div>
        </div>
        <p className="mt-2.5 text-[12px] text-fg-3">
          Copy and apply changes yourself. RepoWatch never writes to your repository.
        </p>
        {error && <p className="mt-2 text-[12px] text-[#ff9c9f]">{error}</p>}
      </div>
    </div>
  )
}

/** Collapsible row-style issue card. */
export default function IssueCard({ issue, onUpdated, onViewFile, defaultOpen = false, showRepo = false }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className={`card overflow-hidden transition-colors duration-150 ${open ? 'border-line-2' : ''}`}>
      <button
        className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-ink-700/40 transition-colors duration-150"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <ChevronRight
          size={16}
          className={`mt-0.5 shrink-0 text-fg-3 transition-transform duration-150 ${open ? 'rotate-90' : ''}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <SeverityBadge severity={issue.severity} />
            <span className="text-[13.5px] font-medium text-fg">{issue.title}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-3">
            <span className="inline-flex items-center gap-1 font-mono">
              <FileCode2 size={12} />
              {issue.file_path}
              {issue.line_number ? `:${issue.line_number}` : ''}
            </span>
            {showRepo && issue.repository_name && <span>{issue.repository_name}</span>}
            <span>{issue.category}</span>
            <span className={issue.source === 'ai' ? 'text-ai' : ''}>
              {issue.source === 'ai' ? `AI · ${issue.agent || 'agent'}` : issue.source}
            </span>
            {issue.cwe && <span className="font-mono">{issue.cwe}</span>}
          </div>
        </div>
        <div className="hidden sm:block shrink-0">
          <VerificationBadge status={issue.verification_status} />
        </div>
      </button>
      {open && (
        <div className="border-t border-line px-4 py-4 sm:pl-11 anim-fade">
          <IssueDetail issue={issue} onUpdated={onUpdated} onViewFile={onViewFile} />
        </div>
      )}
    </div>
  )
}
