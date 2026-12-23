import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bot, Cpu, FileCode2, MessageSquareCode, Send, Trash2, User } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Select from '../components/Select'
import Markdown from '../components/Markdown'
import CodeBlock from '../components/CodeBlock'
import { Drawer } from '../components/Modal'
import SeverityBadge from '../components/SeverityBadge'
import EmptyState, { ErrorState, InlineError } from '../components/EmptyState'
import Spinner, { PageLoader } from '../components/Spinner'
import { useAsync } from '../hooks/useAsync'
import { getAnalysisSource, listAnalyses, listRepositories, sendChat } from '../api'
import { errorMessage } from '../api/client'

const SUGGESTED_PROMPTS = [
  'Why is this code problematic?',
  'How can I fix this vulnerability?',
  'Explain this function.',
  'Generate test cases.',
  'Suggest performance improvements.',
]

const storageKey = (repoId) => `cg_chat_${repoId}`

function loadMessages(repoId) {
  if (!repoId) return []
  try {
    const raw = localStorage.getItem(storageKey(repoId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveMessages(repoId, items) {
  if (!repoId) return
  try {
    localStorage.setItem(storageKey(repoId), JSON.stringify(items))
  } catch {
    /* ignore storage quota errors */
  }
}

export default function Assistant() {
  const [searchParams, setSearchParams] = useSearchParams()
  const reposRes = useAsync(listRepositories, [])
  const repos = reposRes.data || []

  const [repoId, setRepoId] = useState('')
  const [analyses, setAnalyses] = useState([])
  const [analysisId, setAnalysisId] = useState('')

  // Store messages paired with their repoId so switching repos or StrictMode never clobbers localStorage.
  const [msgState, setMsgState] = useState({ repoId: '', items: [] })
  const messages = msgState.repoId === repoId ? msgState.items : []

  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [chatError, setChatError] = useState('')

  const [lastMode, setLastMode] = useState(null)
  const [sources, setSources] = useState([])
  const [relatedIssues, setRelatedIssues] = useState([])
  const [sourceDrawer, setSourceDrawer] = useState(null)

  const listRef = useRef(null)
  const activeRepoRef = useRef('')
  const sourceReqRef = useRef(0)
  const pendingAnalysisParamRef = useRef('')
  activeRepoRef.current = repoId

  // Apply URL query parameters (?repo=, ?analysis=, ?prompt=) when arriving from "Ask AI"
  useEffect(() => {
    const pRepo = searchParams.get('repo')
    const pAnalysis = searchParams.get('analysis')
    const pPrompt = searchParams.get('prompt')
    if (!pRepo && !pAnalysis && !pPrompt) return
    if (pRepo && repos.some((r) => String(r.id) === pRepo)) {
      pendingAnalysisParamRef.current = pAnalysis || ''
      setRepoId(pRepo)
    } else if (pAnalysis) {
      pendingAnalysisParamRef.current = pAnalysis
    }
    if (pPrompt) {
      setInput(pPrompt.slice(0, 4000))
    }
    if (repos.length > 0 || !pRepo) {
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, repos, setSearchParams])

  // Default to first repository once loaded
  useEffect(() => {
    if (!repoId && !searchParams.get('repo') && repos.length > 0) {
      setRepoId(String(repos[0].id))
    }
  }, [repos, repoId, searchParams])

  // Load persisted messages and analyses when repo changes
  useEffect(() => {
    if (!repoId) return
    let cancelled = false
    setMsgState({ repoId, items: loadMessages(repoId) })
    setSources([])
    setRelatedIssues([])
    setLastMode(null)
    setChatError('')
    setAnalysisId('')
    listAnalyses(Number(repoId))
      .then((list) => {
        if (cancelled) return
        const items = list || []
        setAnalyses(items)
        const wanted = pendingAnalysisParamRef.current
        pendingAnalysisParamRef.current = ''
        if (wanted && items.some((a) => String(a.id) === wanted)) {
          setAnalysisId(wanted)
          return
        }
        const completed = items.find((a) => a.status === 'completed')
        if (completed) setAnalysisId(String(completed.id))
      })
      .catch(() => {
        if (!cancelled) setAnalyses([])
      })
    return () => {
      cancelled = true
    }
  }, [repoId])

  useEffect(() => {
    const el = listRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages.length, sending])

  const submitPrompt = async (text) => {
    const trimmed = text.trim()
    if (!trimmed || !repoId || sending) return

    const reqRepoId = repoId
    const prevItems = msgState.repoId === reqRepoId ? msgState.items : []
    const userMsg = { role: 'user', content: trimmed }
    const history = prevItems.slice(-10).map(({ role, content }) => ({
      role,
      content: String(content || '').slice(0, 8000),
    }))
    const optimistic = [...prevItems, userMsg]

    setMsgState({ repoId: reqRepoId, items: optimistic })
    saveMessages(reqRepoId, optimistic)
    setInput('')
    setSending(true)
    setChatError('')

    try {
      const res = await sendChat({
        repository_id: Number(reqRepoId),
        ...(analysisId ? { analysis_id: Number(analysisId) } : {}),
        message: trimmed,
        history,
      })
      const nextItems = [...optimistic, { role: 'assistant', content: res.answer }]
      saveMessages(reqRepoId, nextItems)
      if (activeRepoRef.current === reqRepoId) {
        setMsgState({ repoId: reqRepoId, items: nextItems })
        setLastMode(res.mode)
        setSources(res.sources || [])
        setRelatedIssues(res.related_issues || [])
      }
    } catch (e) {
      // Roll back optimistic user bubble so retries never leave consecutive user turns.
      saveMessages(reqRepoId, prevItems)
      if (activeRepoRef.current === reqRepoId) {
        setMsgState({ repoId: reqRepoId, items: prevItems })
        setInput(trimmed)
        setChatError(errorMessage(e, 'Could not get a response from the assistant'))
      }
    } finally {
      if (activeRepoRef.current === reqRepoId) {
        setSending(false)
      }
    }
  }

  const clearConversation = () => {
    if (!repoId) return
    setMsgState({ repoId, items: [] })
    setSources([])
    setRelatedIssues([])
    setLastMode(null)
    setChatError('')
    localStorage.removeItem(storageKey(repoId))
  }

  const openSource = async (src) => {
    const activeAnalysisId =
      analysisId || String(analyses.find((a) => a.status === 'completed')?.id || '')
    if (!activeAnalysisId) return
    const reqId = ++sourceReqRef.current
    setSourceDrawer({
      path: src.file_path,
      startLine: src.start_line,
      endLine: src.end_line,
      loading: true,
      error: '',
      data: null,
    })
    try {
      const data = await getAnalysisSource(Number(activeAnalysisId), src.file_path)
      if (sourceReqRef.current === reqId) {
        setSourceDrawer({
          path: src.file_path,
          startLine: src.start_line,
          endLine: src.end_line,
          loading: false,
          error: '',
          data,
        })
      }
    } catch (e) {
      if (sourceReqRef.current === reqId) {
        setSourceDrawer({
          path: src.file_path,
          startLine: src.start_line,
          endLine: src.end_line,
          loading: false,
          error: errorMessage(e, 'Could not load source file'),
          data: null,
        })
      }
    }
  }

  if (reposRes.loading && !reposRes.data) return <PageLoader label="Loading repositories…" />

  const header = (
    <PageHeader
      title="AI assistant"
      description="Ask questions grounded in retrieved code chunks and findings from your repository"
      actions={
        lastMode && (
          <span
            className={`tag ${
              lastMode === 'retrieval_only'
                ? 'border-line-2 bg-ink-700 text-fg-2'
                : 'border-ai/35 bg-ai-soft text-ai'
            }`}
          >
            {lastMode === 'retrieval_only' ? <Cpu size={11} strokeWidth={1.5} /> : <Bot size={11} strokeWidth={1.5} />}
            {lastMode === 'retrieval_only' ? 'Retrieval only (no Gemini key)' : 'AI mode'}
          </span>
        )
      }
    />
  )

  if (reposRes.error) {
    return (
      <>
        {header}
        <ErrorState message={reposRes.error} onRetry={reposRes.reload} />
      </>
    )
  }

  if (!repos.length) {
    return (
      <div className="anim-rise">
        {header}
        <div className="card">
          <EmptyState
            icon={MessageSquareCode}
            title="No repositories to chat with"
            description="Analyse a repository first so RepoWatch can index its code chunks and findings."
          >
            <Link to="/app/analyze" className="btn btn-primary">
              Analyse a repository
            </Link>
          </EmptyState>
        </div>
      </div>
    )
  }

  const canOpenSource = Boolean(analysisId || analyses.some((a) => a.status === 'completed'))

  return (
    <div className="anim-rise space-y-4">
      {header}

      {/* Repo + analysis selector */}
      <div className="card p-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-fg-3">Repository</span>
          <Select
            value={repoId}
            onChange={(val) => setRepoId(String(val))}
            ariaLabel="Repository"
            className="min-w-[230px]"
            options={repos.map((r) => ({
              value: String(r.id),
              label: r.repository_name,
              hint: r.primary_language || undefined,
            }))}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-fg-3">Analysis</span>
          <Select
            value={analysisId}
            onChange={(val) => setAnalysisId(String(val))}
            ariaLabel="Analysis"
            className="min-w-[190px]"
            options={[
              { value: '', label: 'Latest' },
              ...analyses.map((a) => ({
                value: String(a.id),
                label: `#${a.id} · ${a.branch || 'main'} (${a.status})`,
              })),
            ]}
          />
        </div>
        {messages.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm ml-auto text-fg-3" onClick={clearConversation}>
            <Trash2 size={13} /> Clear chat
          </button>
        )}
      </div>

      {/* Split-pane */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Left: Conversation */}
        <div className="lg:col-span-2 card flex flex-col h-[calc(100vh-17.5rem)] min-h-[380px]">
          <div ref={listRef} className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <div className="size-10 rounded-lg bg-ai-soft border border-ai/25 grid place-items-center text-ai mb-3">
                  <Bot size={18} />
                </div>
                <h3 className="text-[14.5px] font-medium text-fg">Ask about this repository</h3>
                <p className="mt-1 text-[13px] text-fg-2 max-w-md">
                  Only top-ranked code chunks and findings are retrieved—never the entire repository.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-lg">
                  {SUGGESTED_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => submitPrompt(p)}
                      className="px-3 py-1.5 rounded-lg border border-line bg-ink-850 hover:bg-ink-700 text-[12.5px] text-fg-2 hover:text-fg transition-colors"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div key={idx} className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {m.role === 'assistant' && (
                    <div className="size-7 rounded-lg bg-ai-soft border border-ai/25 grid place-items-center text-ai shrink-0 mt-0.5">
                      <Bot size={14} />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-[13.5px] ${
                      m.role === 'user'
                        ? 'bg-accent text-[#020202] font-medium'
                        : 'bg-ink-850 border border-line text-fg-2'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    ) : (
                      <Markdown text={m.content} />
                    )}
                  </div>
                  {m.role === 'user' && (
                    <div className="size-7 rounded-lg bg-ink-700 border border-line grid place-items-center text-fg-2 shrink-0 mt-0.5">
                      <User size={14} />
                    </div>
                  )}
                </div>
              ))
            )}
            {sending && (
              <div className="flex items-center gap-2.5 text-[13px] text-fg-3">
                <Spinner size={14} /> Retrieving context and generating answer…
              </div>
            )}
          </div>

          {chatError && (
            <div className="px-4 pb-2">
              <InlineError message={chatError} />
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault()
              submitPrompt(input)
            }}
            className="p-3 border-t border-line flex items-center gap-2"
          >
            <input
              type="text"
              className="input flex-1"
              maxLength={4000}
              placeholder="Ask about a file, vulnerability, or function…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
            />
            <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
              <Send size={14} /> Send
            </button>
          </form>
        </div>

        {/* Right: Context used */}
        <div className="card p-4 space-y-5 lg:h-[calc(100vh-17.5rem)] min-h-[380px] overflow-y-auto">
          <div>
            <h3 className="text-[13px] font-medium text-fg">Context used</h3>
            <p className="text-[12px] text-fg-3 mt-0.5">
              Retrieved code chunks and findings from the last reply. Click any source to inspect lines.
            </p>
          </div>

          <div>
            <div className="text-[12px] font-medium text-fg-3 mb-2">Code sources ({sources.length})</div>
            {sources.length ? (
              <ul className="space-y-1.5">
                {sources.map((s, i) => (
                  <li key={`${s.file_path}-${s.start_line}-${i}`}>
                    <button
                      type="button"
                      disabled={!canOpenSource}
                      onClick={() => openSource(s)}
                      className="w-full rounded-lg border border-line bg-ink-850 hover:border-accent/45 hover:bg-ink-800 px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-60 disabled:cursor-default"
                      title={canOpenSource ? `View ${s.file_path} lines ${s.start_line}–${s.end_line}` : undefined}
                    >
                      <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-fg-2 min-w-0 truncate">
                        <FileCode2 size={12} className="text-accent shrink-0" />
                        <span className="truncate">
                          {s.file_path}:{s.start_line}-{s.end_line}
                        </span>
                      </span>
                      {typeof s.score === 'number' && (
                        <span className="font-mono text-[11px] text-fg-3 tabular-nums shrink-0">
                          {s.score.toFixed(2)}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-[12.5px] text-fg-3">No retrieved chunks yet.</div>
            )}
          </div>

          <div>
            <div className="text-[12px] font-medium text-fg-3 mb-2">Related issues ({relatedIssues.length})</div>
            {relatedIssues.length ? (
              <ul className="space-y-2">
                {relatedIssues.map((iss) => (
                  <li key={iss.id} className="rounded-lg border border-line bg-ink-850 p-2.5 space-y-1">
                    <div className="flex items-center gap-2">
                      <SeverityBadge severity={iss.severity} />
                      <span className="text-[12.5px] font-medium text-fg truncate">{iss.title}</span>
                    </div>
                    <div className="font-mono text-[11px] text-fg-3 truncate">
                      {iss.file_path}
                      {iss.line_number ? `:${iss.line_number}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-[12.5px] text-fg-3">No related findings surfaced.</div>
            )}
          </div>
        </div>
      </div>

      <Drawer
        open={Boolean(sourceDrawer)}
        onClose={() => {
          sourceReqRef.current += 1
          setSourceDrawer(null)
        }}
        title={sourceDrawer?.path || 'Source file'}
        subtitle={
          sourceDrawer?.startLine
            ? `Retrieved chunk: lines ${sourceDrawer.startLine}–${sourceDrawer.endLine}`
            : undefined
        }
        width="max-w-3xl"
      >
        {sourceDrawer?.loading && <PageLoader label="Loading source file…" />}
        {sourceDrawer?.error && <InlineError message={sourceDrawer.error} />}
        {sourceDrawer?.data && (
          <CodeBlock
            code={sourceDrawer.data.content}
            startLine={1}
            title={sourceDrawer.data.path}
            language={sourceDrawer.data.language}
            highlight={
              sourceDrawer.startLine ? [sourceDrawer.startLine, sourceDrawer.endLine || sourceDrawer.startLine] : undefined
            }
          />
        )}
      </Drawer>
    </div>
  )
}
