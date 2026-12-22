import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { copyText } from '../lib/format'

export function CopyButton({ text, label = 'Copy', copiedLabel = 'Copied', className = '', iconOnly = false }) {
  const [copied, setCopied] = useState(false)
  const onClick = async (e) => {
    e.stopPropagation()
    if (await copyText(text ?? '')) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    }
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={`btn btn-ghost btn-sm ${iconOnly ? 'px-2' : ''} ${className}`}
      aria-label={label}
      title={label}
    >
      {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} strokeWidth={1.5} />}
      {!iconOnly && <span>{copied ? copiedLabel : label}</span>}
    </button>
  )
}

/**
 * Code block with line numbers. Pure text rendering — no HTML injection.
 * `diff` colours +/- lines for unified diffs.
 */
export default function CodeBlock({
  code,
  startLine = 1,
  title,
  language,
  diff = false,
  highlight,
  maxHeight = 420,
  copyLabel = 'Copy',
  showLineNumbers = true,
}) {
  const text = code ?? ''
  const lines = text.replace(/\n$/, '').split('\n')
  const first = Number.isFinite(startLine) && startLine > 0 ? startLine : 1
  return (
    <div className="rounded-lg border border-line bg-ink-950 overflow-hidden">
      <div className="flex items-center justify-between h-9 pl-3 pr-1 border-b border-line bg-ink-850">
        <div className="flex items-center gap-2 min-w-0 text-[12px] text-fg-3 font-mono">
          <span className="truncate">{title || language || 'code'}</span>
          {title && language && <span className="text-fg-3/70">· {language}</span>}
        </div>
        <CopyButton text={text} label={copyLabel} />
      </div>
      <div className="overflow-auto" style={{ maxHeight }}>
        <pre className="font-mono text-[12.5px] leading-[20px] py-2 min-w-max">
          {lines.map((line, i) => {
            const n = first + i
            let tone = ''
            if (diff) {
              if (line.startsWith('+') && !line.startsWith('+++')) tone = 'bg-ok/10 text-[#9be5bd]'
              else if (line.startsWith('-') && !line.startsWith('---')) tone = 'bg-bad/10 text-[#ffadb0]'
              else if (line.startsWith('@@')) tone = 'text-ai'
              else if (line.startsWith('+++') || line.startsWith('---')) tone = 'text-fg-3'
            }
            const hl = highlight && n >= highlight[0] && n <= highlight[1]
            return (
              <div key={i} className={`flex ${tone} ${hl ? 'bg-sev-high/10' : ''}`}>
                {showLineNumbers && !diff && (
                  <span className="select-none w-12 shrink-0 pr-3 text-right text-fg-3/60 tabular-nums">{n}</span>
                )}
                <code className={`pr-4 whitespace-pre text-fg ${diff ? 'pl-3' : ''} ${tone ? 'text-inherit' : ''}`}>
                  {line || ' '}
                </code>
              </div>
            )
          })}
        </pre>
      </div>
    </div>
  )
}
