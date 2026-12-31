import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, Mail, RefreshCw, ShieldCheck } from 'lucide-react'
import AuthShell from '../layouts/AuthShell'
import { useAuth } from '../context/AuthContext'
import { requestRegisterOtp } from '../api'
import { errorMessage } from '../api/client'
import { InlineError } from '../components/EmptyState'

function Field({ id, label, error, hint, rightSlot, className = '', ...props }) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          className={`input ${rightSlot ? 'pr-10' : ''} ${error ? '!border-bad/60' : ''} ${className}`}
          {...props}
        />
        {rightSlot}
      </div>
      {error ? (
        <p className="mt-1 text-[12px] text-[#ff9c9f]">{error}</p>
      ) : (
        hint && <p className="mt-1 text-[12px] text-fg-3">{hint}</p>
      )}
    </div>
  )
}

function passwordStrength(pw) {
  let score = 0
  if (pw.length >= 8) score += 1
  if (pw.length >= 12) score += 1
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1
  const labels = ['Weak', 'Weak', 'Fair', 'Good', 'Strong']
  const colors = ['bg-bad', 'bg-bad', 'bg-warn', 'bg-[#F5BB6C]', 'bg-ok']
  return { score, label: labels[score], color: colors[score] }
}

function formatCountdown(seconds) {
  const s = Math.max(0, seconds)
  const mins = Math.floor(s / 60)
  const rem = s % 60
  return `${mins}:${String(rem).padStart(2, '0')}`
}

export default function Register() {
  const { verifyRegisterOtp } = useAuth()
  const navigate = useNavigate()

  const [step, setStep] = useState('details') // 'details' | 'verify'
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resending, setResending] = useState(false)

  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', ''])
  const [otpMeta, setOtpMeta] = useState(null) // { otp_token, email, delivery_mode, dev_otp, message }
  const [expiresLeft, setExpiresLeft] = useState(0)
  const [resendLeft, setResendLeft] = useState(0)
  const inputRefs = useRef([])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  useEffect(() => {
    if (step !== 'verify') return
    const timer = setInterval(() => {
      setExpiresLeft((v) => (v > 0 ? v - 1 : 0))
      setResendLeft((v) => (v > 0 ? v - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [step])

  useEffect(() => {
    if (step === 'verify') {
      inputRefs.current[0]?.focus()
    }
  }, [step])

  const validate = () => {
    const e = {}
    if (form.name.trim().length < 2) e.name = 'Enter your name'
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = 'Enter a valid email address'
    if (form.password.length < 8) e.password = 'Use at least 8 characters'
    if (form.confirm !== form.password) e.confirm = 'Passwords do not match'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const sendOtp = async () => {
    const res = await requestRegisterOtp({
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
    })
    setOtpMeta(res)
    setOtpDigits(['', '', '', '', '', ''])
    setExpiresLeft(res.expires_in ?? 600)
    setResendLeft(res.resend_in ?? 30)
    setStep('verify')
  }

  const onRequestOtp = async (ev) => {
    ev.preventDefault()
    setServerError('')
    if (!validate()) return
    setBusy(true)
    try {
      await sendOtp()
    } catch (err) {
      setServerError(errorMessage(err, 'Could not send verification code'))
    } finally {
      setBusy(false)
    }
  }

  const onResend = async () => {
    if (resendLeft > 0 || resending) return
    setServerError('')
    setResending(true)
    try {
      await sendOtp()
      inputRefs.current[0]?.focus()
    } catch (err) {
      setServerError(errorMessage(err, 'Could not resend verification code'))
    } finally {
      setResending(false)
    }
  }

  const applyPastedCode = (text) => {
    const clean = text.replace(/\D/g, '').slice(0, 6)
    if (!clean) return
    const next = ['', '', '', '', '', '']
    for (let i = 0; i < clean.length; i += 1) next[i] = clean[i]
    setOtpDigits(next)
    const focusIdx = Math.min(clean.length, 5)
    inputRefs.current[focusIdx]?.focus()
  }

  const handleDigitChange = (index, value) => {
    const clean = value.replace(/\D/g, '')
    if (clean.length > 1) {
      applyPastedCode(clean)
      return
    }
    setOtpDigits((prev) => {
      const next = [...prev]
      next[index] = clean
      return next
    })
    if (clean && index < 5) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault()
      inputRefs.current[index - 1]?.focus()
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault()
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handlePaste = (e) => {
    e.preventDefault()
    applyPastedCode(e.clipboardData.getData('text'))
  }

  const otpCode = otpDigits.join('')

  const onVerifyOtp = async (ev) => {
    ev.preventDefault()
    setServerError('')
    if (otpCode.length !== 6) {
      setServerError('Enter all 6 digits of your verification code.')
      return
    }
    if (!otpMeta?.otp_token) {
      setServerError('Verification session missing. Request a new code.')
      return
    }
    setBusy(true)
    try {
      await verifyRegisterOtp({
        name: form.name.trim(),
        email: otpMeta.email || form.email.trim(),
        password: form.password,
        otp: otpCode,
        otp_token: otpMeta.otp_token,
      })
      navigate('/app', { replace: true })
    } catch (err) {
      setServerError(errorMessage(err, 'Verification failed'))
    } finally {
      setBusy(false)
    }
  }

  const backToDetails = () => {
    setServerError('')
    setStep('details')
  }

  return (
    <AuthShell
      title={step === 'details' ? 'Create your account' : 'Verify your email'}
      subtitle={
        step === 'details'
          ? 'Analyse a public GitHub repository in under a minute.'
          : `Enter the 6-digit code for ${otpMeta?.email || form.email.trim()}`
      }
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="text-accent hover:underline">
            Log in
          </Link>
        </>
      }
    >
      {step === 'details' ? (
        <form onSubmit={onRequestOtp} noValidate className="space-y-4">
          <InlineError message={serverError} />
          <Field
            id="name"
            label="Name"
            autoComplete="name"
            value={form.name}
            onChange={set('name')}
            error={errors.name}
          />
          <Field
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={set('email')}
            error={errors.email}
            placeholder="you@example.com"
          />
          <div>
            <Field
              id="password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={form.password}
              onChange={set('password')}
              error={errors.password}
              hint={form.password ? undefined : 'At least 8 characters'}
              rightSlot={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-fg-3 hover:text-fg transition-colors"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              }
            />
            {form.password.length > 0 && (() => {
              const s = passwordStrength(form.password)
              return (
                <div className="mt-2 space-y-1">
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className={`h-1 rounded-full transition-colors ${idx <= s.score ? s.color : 'bg-white/[0.08]'}`}
                      />
                    ))}
                  </div>
                  <p className="text-[11.5px] text-fg-3">
                    Password strength: <span className="text-fg-2 font-medium">{s.label}</span>
                  </p>
                </div>
              )
            })()}
          </div>
          <Field
            id="confirm"
            label="Confirm password"
            type={showConfirm ? 'text' : 'password'}
            autoComplete="new-password"
            value={form.confirm}
            onChange={set('confirm')}
            error={errors.confirm}
            rightSlot={
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-fg-3 hover:text-fg transition-colors"
              >
                {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            }
          />
          <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-[12px] text-fg-2">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#F5BB6C]" />
            <span>We&apos;ll send a 6-digit OTP verification code to confirm your email before creating your account.</span>
          </div>
          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy ? 'Sending code…' : 'Send verification code'}
          </button>
        </form>
      ) : (
        <form onSubmit={onVerifyOtp} noValidate className="space-y-4">
          <InlineError message={serverError} />

          <button
            type="button"
            onClick={backToDetails}
            className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-2 hover:text-fg transition-colors"
          >
            <ArrowLeft size={14} />
            Change email or details
          </button>

          {otpMeta?.delivery_mode === 'preview' && otpMeta?.dev_otp ? (
            <div className="rounded-xl border border-[#F5BB6C]/35 bg-[#F5BB6C]/[0.08] p-3.5 text-[12.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#F5BB6C]">Preview OTP Mode</span>
                <button
                  type="button"
                  onClick={() => applyPastedCode(otpMeta.dev_otp)}
                  className="rounded-lg border border-[#F5BB6C]/40 bg-[#F5BB6C]/15 px-2.5 py-1 text-[11.5px] font-medium text-[#F5BB6C] hover:bg-[#F5BB6C]/25 transition-colors"
                >
                  Fill code
                </button>
              </div>
              <div className="mt-2 font-mono text-[22px] font-semibold tracking-[0.28em] text-[#F5BB6C]">
                {otpMeta.dev_otp}
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-fg-2">
                Email delivery (Resend or SMTP) isn&apos;t configured on the server yet, so your code is shown here for testing.
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-[12.5px] text-fg-2">
              <Mail size={15} className="mt-0.5 shrink-0 text-[#F5BB6C]" />
              <span>Check your inbox (and spam folder) for your 6-digit verification code.</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="label !mb-0" htmlFor="otp-0">
                Verification code
              </label>
              <span className={`font-mono text-[12px] ${expiresLeft === 0 ? 'text-[#ff9c9f]' : 'text-fg-3'}`}>
                {expiresLeft > 0 ? `Expires in ${formatCountdown(expiresLeft)}` : 'Code expired'}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-2" onPaste={handlePaste}>
              {otpDigits.map((digit, i) => (
                <input
                  key={i}
                  id={`otp-${i}`}
                  ref={(el) => {
                    inputRefs.current[i] = el
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={i === 0 ? 'one-time-code' : 'off'}
                  maxLength={6}
                  aria-label={`Digit ${i + 1}`}
                  value={digit}
                  onChange={(e) => handleDigitChange(i, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(i, e)}
                  className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#0A0A0C] text-center font-mono text-[20px] font-semibold text-fg outline-none transition-colors focus:border-[#F5BB6C] focus:ring-2 focus:ring-[#F5BB6C]/25"
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary w-full"
            disabled={busy || otpCode.length !== 6 || expiresLeft === 0}
          >
            {busy ? 'Verifying…' : 'Verify & create account'}
          </button>

          <div className="flex items-center justify-between pt-1 text-[12.5px] text-fg-2">
            <span>Didn&apos;t receive a code?</span>
            <button
              type="button"
              onClick={onResend}
              disabled={resendLeft > 0 || resending}
              className="inline-flex items-center gap-1.5 font-medium text-[#F5BB6C] hover:underline disabled:text-fg-3 disabled:no-underline disabled:cursor-not-allowed"
            >
              <RefreshCw size={12.5} className={resending ? 'animate-spin' : ''} />
              {resendLeft > 0 ? `Resend in ${resendLeft}s` : resending ? 'Sending…' : 'Resend code'}
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  )
}
