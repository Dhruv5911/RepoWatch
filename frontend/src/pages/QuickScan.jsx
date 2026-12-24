import { useMemo, useState } from 'react'
import { Bot, Code2, Play, ShieldCheck, Trash2 } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Select from '../components/Select'
import StatCard from '../components/StatCard'
import SeverityBadge from '../components/SeverityBadge'
import CodeBlock, { CopyButton } from '../components/CodeBlock'
import Markdown from '../components/Markdown'
import { CategoryTag, ModeBadge, SourceBadge, Tag } from '../components/Badges'
import EmptyState, { InlineError } from '../components/EmptyState'
import Spinner from '../components/Spinner'
import { useAuth } from '../context/AuthContext'
import { useHealth } from '../hooks/useAsync'
import { scanSnippet } from '../api'
import { errorMessage } from '../api/client'
import { formatDuration, formatScore, scoreTone } from '../lib/format'

const LANGUAGES = ['Python', 'JavaScript', 'TypeScript', 'Java', 'Go', 'PHP', 'Ruby', 'Dockerfile', 'YAML']
const DEFAULT_FILENAMES = {
  Python: 'snippet.py',
  JavaScript: 'snippet.js',
  TypeScript: 'snippet.ts',
  Java: 'Snippet.java',
  Go: 'snippet.go',
  PHP: 'snippet.php',
  Ruby: 'snippet.rb',
  Dockerfile: 'Dockerfile',
  YAML: 'config.yml',
}
const DEFAULT_FILENAME_VALUES = new Set(Object.values(DEFAULT_FILENAMES))

const PRESETS = [
  {
    id: 'py',
    label: 'Python SQLi + secrets',
    language: 'Python',
    filename: 'auth.py',
    code: `import sqlite3
import subprocess

API_SECRET_TOKEN = "demo-hardcoded-api-secret-998877"

def get_user(conn: sqlite3.Connection, username: str):
    query = f"SELECT id, email FROM users WHERE username = '{username}'"
    return conn.execute(query).fetchone()

def ping_host(host: str):
    return subprocess.check_output(f"ping -c 1 {host}", shell=True)
`,
  },
  {
    id: 'js',
    label: 'Express XSS + eval',
    language: 'JavaScript',
    filename: 'handler.js',
    code: `export function renderBanner(el, userInput, expr) {
  el.innerHTML = '<h2>Welcome ' + userInput + '</h2>'
  const result = eval(expr)
  if (userInput == null) return ''
  return result
}
`,
  },
  {
    id: 'docker',
    label: 'Insecure Dockerfile',
    language: 'Dockerfile',
    filename: 'Dockerfile',
    code: `FROM python:latest
WORKDIR /app
COPY . .
RUN pip install -r requirements.txt
ENV AWS_SECRET_ACCESS_KEY=demo-fake-key-1234567890
CMD ["python", "app.py"]
`,
  },
]

export default function QuickScan() {
  const { user } = useAuth()
  const { health } = useHealth()
  const aiAvailable = Boolean(health?.ai_enabled || user?.has_gemini_key)

  const [language, setLanguage] = useState('Python')
  const [filename, setFilename] = useState('snippet.py')
  const [code, setCode] = useState(PRESETS[0].code)
  const [useAi, setUseAi] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const lineCount = useMemo(() => (code ? code.split('\n').length : 0), [code])

  const applyPreset = (p) => {
    setLanguage(p.language)
    setFilename(p.filename)
    setCode(p.code)
    setError('')
    setResult(null)
  }

  const runScan = async () => {
    if (!code.trim()) {
      setError('Paste a code snippet to scan.')
      return
    }
    setScanning(true)
    setError('')
    try {
      const res = await scanSnippet({
        code,
        language,
        filename: filename.trim() || undefined,
        use_ai: aiAvailable && useAi,
      })
      setResult(res)
    } catch (e) {
      setError(errorMessage(e, 'Could not scan snippet'))
    } finally {
      setScanning(false)
    }
  }

  const sevCounts = useMemo(() => {
    const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 }
    for (const iss of result?.issues || []) {
      if (iss.severity in counts) counts[iss.severity] += 1
    }
    return counts
  }, [result])

  return (
    <div className="anim-rise space-y-5">
      <PageHeader
        title="Quick scan"
        description="Paste any code snippet for an instant in-memory static or AI security check — nothing is stored or executed"
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => applyPreset(p)}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_1fr] gap-5 items-start">
        {/* Left: Code editor */}
        <section className="card p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="qs-lang">
                Language
              </label>
              <Select
                id="qs-lang"
                value={language}
                onChange={(val) => {
                  setLanguage(val)
                  if (!filename.trim() || DEFAULT_FILENAME_VALUES.has(filename.trim())) {
                    setFilename(DEFAULT_FILENAMES[val] || 'snippet.txt')
                  }
                }}
                options={LANGUAGES.map((l) => ({ value: l, label: l }))}
              />
            </div>
            <div>
              <label className="label" htmlFor="qs-file">
                Filename (optional)
              </label>
              <input
                id="qs-file"
                type="text"
                className="input font-mono text-[12.5px]"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="e.g. auth.py"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="label mb-0" htmlFor="qs-code">
                Code snippet
              </label>
              <div className="flex items-center gap-2 text-[11.5px] text-fg-3 font-mono tabular-nums">
                <span>{lineCount} lines</span>
                {code && (
                  <button
                    type="button"
                    onClick={() => {
                      setCode('')
                      setResult(null)
                      setError('')
                    }}
                    className="inline-flex items-center gap-1 text-fg-3 hover:text-fg transition-colors"
                  >
                    <Trash2 size={12} /> Clear
                  </button>
                )}
              </div>
            </div>
            <textarea
              id="qs-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !scanning && code.trim()) {
                  e.preventDefault()
                  runScan()
                }
              }}
              spellCheck={false}
              rows={15}
              placeholder="Paste Python, JavaScript, TypeScript, Go, Java, PHP, YAML, or Dockerfile content…"
              className="w-full rounded-xl border border-white/10 bg-[#050506] p-3.5 font-mono text-[12.5px] leading-[20px] text-fg placeholder:text-fg-3 focus:outline-none focus:border-accent/60 resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              role="switch"
              aria-checked={aiAvailable && useAi}
              disabled={!aiAvailable}
              onClick={() => setUseAi((v) => !v)}
              className="inline-flex items-center gap-2.5 text-[12.5px] text-fg-2 disabled:opacity-50"
              title={aiAvailable ? 'Add a single-shot Gemini security & bug review' : 'Configure a Gemini key in Settings to enable AI review'}
            >
              <span
                className={`relative w-9 h-5 rounded-full border transition-colors ${
                  aiAvailable && useAi ? 'bg-accent/25 border-accent/60' : 'bg-[#050506] border-white/15'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 size-3.5 rounded-full transition-transform duration-200 ${
                    aiAvailable && useAi ? 'bg-accent translate-x-4' : 'bg-fg-3 translate-x-0'
                  }`}
                />
              </span>
              <Bot size={14} className={aiAvailable && useAi ? 'text-accent' : 'text-fg-3'} />
              <span>Include Gemini AI review</span>
            </button>

            <button
              type="button"
              className="btn btn-primary rounded-full px-5"
              onClick={runScan}
              disabled={scanning || !code.trim()}
            >
              {scanning ? (
                <>
                  <Spinner size={14} /> Scanning…
                </>
              ) : (
                <>
                  <Play size={14} /> Scan snippet
                  <kbd className="ml-1 rounded bg-black/15 px-1.5 py-0.5 font-mono text-[10.5px] font-normal">
                    Ctrl+↵
                  </kbd>
                </>
              )}
            </button>
          </div>

          {error && <InlineError message={error} />}
        </section>

        {/* Right: Results */}
        <section className="space-y-4">
          {!result && !scanning && (
            <div className="card">
              <EmptyState
                icon={Code2}
                title="Ready to scan"
                description="Run a scan on the code snippet to see AST & pattern findings, CWE identifiers, quality score, and copyable patches."
              />
            </div>
          )}

          {scanning && (
            <div className="card p-10 flex flex-col items-center justify-center gap-3 text-[13px] text-fg-3">
              <Spinner size={20} />
              <span>{aiAvailable && useAi ? 'Running static & Gemini AI checks…' : 'Running static & AST checks…'}</span>
            </div>
          )}

          {result && !scanning && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <StatCard
                  label="Score"
                  value={formatScore(result.quality_score)}
                  valueClass={scoreTone(result.quality_score)}
                />
                <StatCard label="Findings" value={result.issues.length} />
                <StatCard
                  label="Crit / High"
                  value={sevCounts.critical + sevCounts.high}
                  valueClass={sevCounts.critical ? 'text-sev-critical' : sevCounts.high ? 'text-sev-high' : ''}
                />
                <StatCard label="Time" value={formatDuration(result.duration_ms)} />
              </div>

              <div className="card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                <span className="font-mono text-fg-2">
                  {result.filename} · {result.lines} lines
                </span>
                <ModeBadge mode={result.mode} />
              </div>

              {result.issues.length === 0 ? (
                <div className="card">
                  <EmptyState
                    icon={ShieldCheck}
                    title="No issues detected"
                    description="Static analysers found no bugs or security patterns in this snippet."
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {result.issues.map((iss, idx) => (
                    <article key={`${iss.title}-${iss.line_number}-${idx}`} className="card p-4 space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SeverityBadge severity={iss.severity} />
                        <CategoryTag category={iss.category} />
                        <SourceBadge source={iss.source} agent={iss.agent} />
                        {iss.cwe && <Tag className="font-mono">{iss.cwe}</Tag>}
                        {iss.line_number && (
                          <span className="ml-auto font-mono text-[11.5px] text-fg-3">
                            line {iss.line_number}
                          </span>
                        )}
                      </div>
                      <h3 className="text-[14px] font-medium text-fg">{iss.title}</h3>
                      {iss.description && <Markdown text={iss.description} className="text-[13px]" />}
                      {iss.code_snippet && (
                        <CodeBlock
                          code={iss.code_snippet}
                          startLine={Math.max(1, (iss.line_number || 1) - 1)}
                          title={iss.file_path}
                          language={iss.language}
                        />
                      )}
                      {iss.suggested_fix && (
                        <div className="rounded-lg border border-line bg-ink-850 px-3 py-2 text-[12.5px] text-fg-2">
                          <span className="font-medium text-fg">Suggested fix: </span>
                          {iss.suggested_fix}
                        </div>
                      )}
                      {iss.patch && (
                        <div className="space-y-2">
                          <CodeBlock code={iss.patch} diff title="patch.diff" copyLabel="Copy diff" />
                        </div>
                      )}
                      {!iss.patch && iss.fixed_code && (
                        <div className="flex justify-end">
                          <CopyButton text={iss.fixed_code} label="Copy fixed code" className="btn-secondary !text-fg" />
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}
