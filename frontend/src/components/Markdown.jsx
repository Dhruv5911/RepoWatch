import { Fragment } from 'react'
import CodeBlock from './CodeBlock'

/**
 * Tiny, safe markdown renderer. Produces React elements only — never injects HTML.
 * Supports: headings (#..####), paragraphs, bullet / numbered lists, fenced code,
 * inline code, **bold**, *italic*, and [links](https://...) (http/https only).
 */

function renderInline(text, keyPrefix = 'i') {
  const out = []
  // order matters: code first so we don't format inside it
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)\s]+\))|(\*[^*\s][^*]*\*)/g
  let last = 0
  let m
  let k = 0
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const tok = m[0]
    const key = `${keyPrefix}-${k++}`
    if (m[1]) {
      out.push(
        <code key={key} className="font-mono text-[12.5px] px-1 py-px rounded bg-ink-700 border border-line text-fg">
          {tok.slice(1, -1)}
        </code>,
      )
    } else if (m[2]) {
      out.push(
        <strong key={key} className="font-semibold text-fg">
          {tok.slice(2, -2)}
        </strong>,
      )
    } else if (m[3]) {
      const lm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok)
      const href = lm?.[2] || ''
      if (/^https?:\/\//i.test(href)) {
        out.push(
          <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
            {lm[1]}
          </a>,
        )
      } else {
        out.push(lm?.[1] || tok)
      }
    } else if (m[4]) {
      out.push(<em key={key}>{tok.slice(1, -1)}</em>)
    }
    last = m.index + tok.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const FENCE_OPEN_RE = /^\s*```\s*([^\s`]*)(?:\s[^`]*)?$/
const FENCE_CLOSE_RE = /^\s*```\s*$/

function parseBlocks(src) {
  const lines = (src || '').replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const fence = FENCE_OPEN_RE.exec(line)
    if (fence) {
      const lang = fence[1]
      const body = []
      i++
      while (i < lines.length && !FENCE_CLOSE_RE.test(lines[i])) {
        body.push(lines[i])
        i++
      }
      i++ // closing fence
      blocks.push({ type: 'code', lang, text: body.join('\n') })
      continue
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h) {
      blocks.push({ type: 'h', level: h[1].length, text: h[2] })
      i++
      continue
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ul', items })
      continue
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ol', items })
      continue
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }
    if (!line.trim()) {
      i++
      continue
    }
    const para = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !FENCE_OPEN_RE.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      para.push(lines[i])
      i++
    }
    if (para.length === 0) {
      para.push(lines[i])
      i++
    }
    blocks.push({ type: 'p', text: para.join(' ') })
  }
  return blocks
}

const H_CLASSES = {
  1: 'text-[17px] font-semibold mt-5 mb-2',
  2: 'text-[15px] font-semibold mt-5 mb-2',
  3: 'text-[14px] font-semibold mt-4 mb-1.5',
  4: 'text-[13px] font-semibold mt-3 mb-1',
}

export default function Markdown({ text, className = '' }) {
  const blocks = parseBlocks(text)
  return (
    <div className={`text-[13.5px] leading-[22px] text-fg-2 [&>*:first-child]:mt-0 ${className}`}>
      {blocks.map((b, idx) => {
        const key = `b${idx}`
        switch (b.type) {
          case 'code':
            return (
              <div key={key} className="my-3">
                <CodeBlock code={b.text} language={b.lang || 'text'} maxHeight={360} />
              </div>
            )
          case 'h': {
            const Tag = `h${Math.min(b.level + 1, 6)}`
            return (
              <Tag key={key} className={`${H_CLASSES[b.level]} text-fg`}>
                {renderInline(b.text, key)}
              </Tag>
            )
          }
          case 'ul':
            return (
              <ul key={key} className="my-2 pl-5 list-disc space-y-1 marker:text-fg-3">
                {b.items.map((it, j) => (
                  <li key={j}>{renderInline(it, `${key}-${j}`)}</li>
                ))}
              </ul>
            )
          case 'ol':
            return (
              <ol key={key} className="my-2 pl-5 list-decimal space-y-1 marker:text-fg-3">
                {b.items.map((it, j) => (
                  <li key={j}>{renderInline(it, `${key}-${j}`)}</li>
                ))}
              </ol>
            )
          case 'hr':
            return <hr key={key} className="my-4 border-line" />
          default:
            return (
              <p key={key} className="my-2">
                {renderInline(b.text, key).map((n, j) => (
                  <Fragment key={j}>{n}</Fragment>
                ))}
              </p>
            )
        }
      })}
    </div>
  )
}
