import { useState } from 'react'
import { Bot, CheckCircle2, KeyRound, LogOut, Server, Shield, Trash2, User } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { InlineError } from '../components/EmptyState'
import Spinner from '../components/Spinner'
import { useAuth } from '../context/AuthContext'
import { useHealth } from '../hooks/useAsync'
import { deleteGeminiKey, deleteGithubToken, setGeminiKey, setGithubToken } from '../api'
import { errorMessage } from '../api/client'
import { formatDate } from '../lib/format'

export default function Settings() {
  const { user, setUser, logout } = useAuth()
  const { health, error: healthError } = useHealth()

  const [pat, setPat] = useState('')
  const [savingPat, setSavingPat] = useState(false)
  const [removingPat, setRemovingPat] = useState(false)
  const [patError, setPatError] = useState('')
  const [patSuccess, setPatSuccess] = useState('')

  const [geminiKey, setGeminiKeyInput] = useState('')
  const [savingGemini, setSavingGemini] = useState(false)
  const [removingGemini, setRemovingGemini] = useState(false)
  const [geminiError, setGeminiError] = useState('')
  const [geminiSuccess, setGeminiSuccess] = useState('')

  const saveToken = async (e) => {
    e.preventDefault()
    if (!pat.trim()) return
    setSavingPat(true)
    setPatError('')
    setPatSuccess('')
    try {
      const updated = await setGithubToken(pat.trim())
      setUser(updated)
      setPat('')
      setPatSuccess('GitHub token validated and saved.')
    } catch (err) {
      setPatError(errorMessage(err, 'Could not save GitHub token'))
    } finally {
      setSavingPat(false)
    }
  }

  const removeToken = async () => {
    setRemovingPat(true)
    setPatError('')
    setPatSuccess('')
    try {
      const updated = await deleteGithubToken()
      setUser(updated)
      setPatSuccess('GitHub token removed.')
    } catch (err) {
      setPatError(errorMessage(err, 'Could not remove GitHub token'))
    } finally {
      setRemovingPat(false)
    }
  }

  const saveGemini = async (e) => {
    e.preventDefault()
    if (!geminiKey.trim()) return
    setSavingGemini(true)
    setGeminiError('')
    setGeminiSuccess('')
    try {
      const updated = await setGeminiKey(geminiKey.trim())
      setUser(updated)
      setGeminiKeyInput('')
      setGeminiSuccess('Gemini API key saved and encrypted.')
    } catch (err) {
      setGeminiError(errorMessage(err, 'Could not save Gemini API key'))
    } finally {
      setSavingGemini(false)
    }
  }

  const removeGemini = async () => {
    setRemovingGemini(true)
    setGeminiError('')
    setGeminiSuccess('')
    try {
      const updated = await deleteGeminiKey()
      setUser(updated)
      setGeminiSuccess('Gemini API key removed.')
    } catch (err) {
      setGeminiError(errorMessage(err, 'Could not remove Gemini API key'))
    } finally {
      setRemovingGemini(false)
    }
  }

  return (
    <div className="anim-rise max-w-3xl space-y-5">
      <PageHeader title="Settings" description="Manage your profile, GitHub token, Gemini API key, and backend status" />

      {/* Profile */}
      <section className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[14px] font-medium text-fg">
            <User size={16} className="text-accent" /> Profile
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>
            <LogOut size={14} /> Sign out
          </button>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13px] pt-2 border-t border-line">
          <div>
            <dt className="text-fg-3 text-[12px]">Name</dt>
            <dd className="text-fg font-medium mt-0.5">{user?.name || '—'}</dd>
          </div>
          <div>
            <dt className="text-fg-3 text-[12px]">Email</dt>
            <dd className="text-fg font-medium mt-0.5 flex flex-wrap items-center gap-2">
              <span>{user?.email || '—'}</span>
              {user?.email_verified && (
                <span className="tag border-ok/30 bg-ok/10 text-ok text-[11px]">
                  <CheckCircle2 size={11} /> Verified
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-fg-3 text-[12px]">Member since</dt>
            <dd className="text-fg-2 mt-0.5">{formatDate(user?.created_at, false)}</dd>
          </div>
        </dl>
      </section>

      {/* GitHub PAT */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-medium text-fg">
            <KeyRound size={16} className="text-accent" /> GitHub Personal Access Token
          </div>
          {user?.has_github_token ? (
            <span className="tag border-ok/30 bg-ok/10 text-ok">
              <CheckCircle2 size={11} /> Token connected
            </span>
          ) : (
            <span className="tag border-line-2 bg-ink-700 text-fg-3">Not configured</span>
          )}
        </div>

        <p className="text-[13px] text-fg-2 leading-5">
          Optional for public repositories; required to inspect and analyse private repositories or avoid GitHub API
          rate limits. Your token is validated against GitHub, encrypted server-side (Fernet), and never returned to
          the browser.
        </p>

        <form onSubmit={saveToken} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="password"
            className="input flex-1 font-mono text-[12.5px]"
            placeholder={user?.has_github_token ? 'Enter a new token to replace existing…' : 'ghp_… or github_pat_…'}
            value={pat}
            onChange={(e) => setPat(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary" disabled={savingPat || removingPat || !pat.trim()}>
            {savingPat ? (
              <>
                <Spinner size={14} /> Validating…
              </>
            ) : (
              'Save token'
            )}
          </button>
          {user?.has_github_token && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={removeToken}
              disabled={removingPat || savingPat}
            >
              <Trash2 size={14} /> {removingPat ? 'Removing…' : 'Remove'}
            </button>
          )}
        </form>

        {patError && <InlineError message={patError} />}
        {patSuccess && (
          <div className="rounded-lg border border-ok/30 bg-ok/10 px-3 py-2 text-[13px] text-ok flex items-center gap-2">
            <Shield size={14} /> {patSuccess}
          </div>
        )}
      </section>

      {/* Gemini API Key */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-medium text-fg">
            <Bot size={16} className="text-accent" /> Gemini API Key
          </div>
          {user?.has_gemini_key || health?.ai_enabled ? (
            <span className="tag border-ok/30 bg-ok/10 text-ok">
              <CheckCircle2 size={11} /> {user?.has_gemini_key ? 'Personal key connected' : 'Server key active'}
            </span>
          ) : (
            <span className="tag border-line-2 bg-ink-700 text-fg-3">Not configured</span>
          )}
        </div>

        <p className="text-[13px] text-fg-2 leading-5">
          Enables the four LangGraph AI agents (bug, security, test generation, code explanation) and repository-aware
          assistant answers. Encrypted server-side (Fernet) and never returned to the browser.
        </p>

        <form onSubmit={saveGemini} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="password"
            className="input flex-1 font-mono text-[12.5px]"
            placeholder={user?.has_gemini_key ? 'Enter a new Gemini key to replace existing…' : 'AIza… or AQ.…'}
            value={geminiKey}
            onChange={(e) => setGeminiKeyInput(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary" disabled={savingGemini || removingGemini || !geminiKey.trim()}>
            {savingGemini ? (
              <>
                <Spinner size={14} /> Saving…
              </>
            ) : (
              'Save key'
            )}
          </button>
          {user?.has_gemini_key && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={removeGemini}
              disabled={removingGemini || savingGemini}
            >
              <Trash2 size={14} /> {removingGemini ? 'Removing…' : 'Remove'}
            </button>
          )}
        </form>

        {geminiError && <InlineError message={geminiError} />}
        {geminiSuccess && (
          <div className="rounded-lg border border-ok/30 bg-ok/10 px-3 py-2 text-[13px] text-ok flex items-center gap-2">
            <Shield size={14} /> {geminiSuccess}
          </div>
        )}
      </section>

      {/* System status */}
      <section className="card p-5 space-y-4">
        <div className="flex items-center gap-2 text-[14px] font-medium text-fg">
          <Server size={16} className="text-accent" /> System status
        </div>
        {healthError ? (
          <InlineError message={healthError} />
        ) : !health ? (
          <div className="flex items-center gap-2 text-[13px] text-fg-3">
            <Spinner size={14} /> Checking backend health…
          </div>
        ) : (
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-[13px] pt-2 border-t border-line">
            <div>
              <dt className="text-fg-3 text-[12px]">API status</dt>
              <dd className="text-ok font-medium mt-0.5 capitalize">{health.status}</dd>
            </div>
            <div>
              <dt className="text-fg-3 text-[12px]">Version</dt>
              <dd className="font-mono text-fg mt-0.5">{health.version}</dd>
            </div>
            <div>
              <dt className="text-fg-3 text-[12px]">Database</dt>
              <dd className="text-fg mt-0.5">{health.database}</dd>
            </div>
            <div>
              <dt className="text-fg-3 text-[12px]">AI agents</dt>
              <dd className="text-fg mt-0.5">
                {user?.has_gemini_key
                  ? `Enabled (Personal key · ${health.model || 'Gemini'})`
                  : health.ai_enabled
                    ? `Enabled (${health.model || 'Gemini'})`
                    : 'Disabled (static_only)'}
              </dd>
            </div>
            <div>
              <dt className="text-fg-3 text-[12px]">LangGraph</dt>
              <dd className="text-fg mt-0.5">{health.langgraph_available ? 'Available' : 'Unavailable'}</dd>
            </div>
            <div>
              <dt className="text-fg-3 text-[12px]">Semgrep</dt>
              <dd className="text-fg mt-0.5">{health.semgrep_available ? 'Available' : 'Unavailable'}</dd>
            </div>
            <div>
              <dt className="text-fg-3 text-[12px]">Email OTP</dt>
              <dd className="text-fg mt-0.5">
                {health.otp_required
                  ? health.email_delivery_configured
                    ? 'Required (Email)'
                    : 'Required (Preview)'
                  : 'Disabled'}
              </dd>
            </div>
          </dl>
        )}
      </section>
    </div>
  )
}
