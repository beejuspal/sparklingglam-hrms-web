import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, CalendarCheck, ClipboardCheck, Loader2, LockKeyhole, Mail, RotateCw, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router'
import { z } from 'zod'
import { ApiError } from '../../services/api-client'
import { authError, meKey, requestOtp, resendOtp, useCurrentUser, verifyOtp, type OtpChallenge } from './api'
import { OtpInput, type OtpInputHandle } from './OtpInput'

const emailSchema = z.object({ email: z.string().trim().min(1, 'Enter your work email.').max(320).email('Enter a valid email address.') })

export function LoginPage() {
  const current = useCurrentUser()
  const [challenge, setChallenge] = useState<{ email: string; value: OtpChallenge } | null>(null)
  if (current.isPending) return <main className="auth-loading" role="status">Restoring your session…</main>
  if (current.data) return <Navigate to="/app" replace />
  return (
    <main className="login-page">
      <a href="#sign-in" className="skip-link">Skip to sign in</a>
      <aside className="login-story" aria-label="About your workspace">
        <div className="brand"><span className="brand-mark"><Sparkles size={23} aria-hidden="true" /></span><span>SparklingGlam<small>People workspace</small></span></div>
        <div className="login-story-content"><span className="eyebrow">Made for your everyday</span><h2>Good days begin<br />with a little clarity.</h2><p>One familiar place to connect with your people, keep track of your workday and move things forward.</p>
          <div className="login-highlights"><div className="login-highlight"><span><Users size={18} aria-hidden="true" /></span>Your people, brought together</div><div className="login-highlight"><span><CalendarCheck size={18} aria-hidden="true" /></span>A clearer view of your attendance</div><div className="login-highlight"><span><ClipboardCheck size={18} aria-hidden="true" /></span>Requests and approvals in one place</div></div>
        </div>
        <p className="login-story-footer"><LockKeyhole size={14} aria-hidden="true" />A private workspace for your organization.</p>
      </aside>
      <div className="login-form-side">
        <div className="brand login-mobile-brand"><span className="brand-mark"><Sparkles size={22} aria-hidden="true" /></span><span>SparklingGlam<small>People workspace</small></span></div>
        <section id="sign-in" tabIndex={-1} className="login-card" aria-labelledby="login-title">
          <p className="login-step-label"><span>{challenge ? '02' : '01'}</span>{challenge ? 'Verify your email' : 'Sign in to your workspace'}</p>
          <span className="login-form-icon"><Mail size={25} aria-hidden="true" /></span>
          {challenge ? <CodeForm key={challenge.value.challengeId} email={challenge.email} initial={challenge.value} onChangeEmail={() => setChallenge(null)} /> : <EmailForm onRequested={(email, value) => setChallenge({ email, value })} />}
          <p className="login-access-note"><ShieldCheck size={17} className="mt-0.5 shrink-0" aria-hidden="true" />Only administrator-provisioned accounts can sign in. Contact your administrator if you need access.</p>
        </section>
        <footer className="login-footer"><span>SparklingGlam HRMS</span><span>Secure. Simple. Connected.</span></footer>
      </div>
    </main>
  )
}

function EmailForm({ onRequested }: { onRequested: (email: string, challenge: OtpChallenge) => void }) {
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof emailSchema>>({ resolver: zodResolver(emailSchema), defaultValues: { email: '' } })
  return <>
    <h1 id="login-title" className="text-3xl font-semibold tracking-tight">Welcome back</h1>
    <p className="mt-3 text-sm leading-relaxed text-stone-600">Enter the email address your administrator registered for you.</p>
    <form className="mt-7" noValidate onSubmit={handleSubmit(async ({ email }) => {
      setError('')
      try { onRequested(email, await requestOtp(email)) } catch (failure) { setError(authError(failure)) }
    })}>
      <label className="field-label" htmlFor="email">Work email</label>
      <input className="text-input mt-2" id="email" type="email" autoComplete="email" placeholder="you@company.com" autoCapitalize="none" spellCheck={false} autoFocus aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'email-error' : undefined} {...register('email')} />
      {errors.email && <p id="email-error" className="field-error">{errors.email.message}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="primary-button mt-6 flex w-full items-center justify-center gap-2" disabled={isSubmitting} type="submit">{isSubmitting ? 'Sending code…' : 'Send sign-in code'}<ArrowRight size={16} aria-hidden="true" /></button>
    </form>
  </>
}

/** Shows enough of the address to recognise it: first and last character of the name, full domain. */
function maskEmail(email: string) {
  const at = email.lastIndexOf('@')
  if (at < 1) return email
  const name = email.slice(0, at)
  return (name.length <= 2 ? name[0] + '•' : name[0] + '•'.repeat(Math.min(5, name.length - 2)) + name[name.length - 1]) + email.slice(at)
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

function CodeForm({ email, initial, onChangeEmail }: { email: string; initial: OtpChallenge; onChangeEmail: () => void }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [challenge, setChallenge] = useState(initial)
  const [resendAt, setResendAt] = useState(() => Date.now() + initial.resendAfterSeconds * 1000)
  const [now, setNow] = useState(() => Date.now())
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [shake, setShake] = useState(false)
  const [notice, setNotice] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const boxes = useRef<OtpInputHandle>(null)
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000))
  const busy = verifying || resending
  function fail(message: string) {
    setError(message); setCode(''); setShake(true)
    window.setTimeout(() => setShake(false), 400)
    requestAnimationFrame(() => boxes.current?.focus())
  }
  async function verify(value: string) {
    if (busy) return
    if (!/^[0-9]{6}$/.test(value)) { fail('Enter all six digits of your code.'); return }
    setError(''); setNotice(''); setVerifying(true)
    try { const user = await verifyOtp(challenge.challengeId, value); client.setQueryData(meKey, user); navigate('/app', { replace: true }) }
    catch (failure) { fail(authError(failure)) }
    finally { setVerifying(false) }
  }
  return <>
    <h1 id="login-title" className="text-3xl font-semibold tracking-tight">Check your inbox</h1>
    <p className="mt-3 text-sm leading-relaxed text-stone-600">If this address is registered and active, a six-digit code will be emailed to it. Codes expire in {Math.ceil(challenge.expiresInSeconds / 60)} minutes.</p>
    <p className="mt-4"><span className="otp-email" title={email}><Mail size={14} aria-hidden="true" /><span aria-label={'Email ' + email}>{maskEmail(email)}</span></span></p>
    <form className="mt-6" noValidate onSubmit={event => { event.preventDefault(); void verify(code) }}>
      <p className="field-label" id="otp-label">Enter the six-digit code</p>
      <OtpInput ref={boxes} value={code} disabled={verifying} invalid={Boolean(error)} shake={shake} describedBy="otp-label otp-help otp-error"
        onChange={value => { setCode(value); if (error) setError('') }} onComplete={value => { void verify(value) }} />
      <p id="otp-help" className="mt-3 text-xs text-stone-500">Type or paste the code from your email. It is checked as soon as all six digits are in.</p>
      <div id="otp-error" aria-live="assertive">{error && <p className="field-error mt-3" role="alert">{error}</p>}</div>
      <button className="primary-button mt-5 flex w-full items-center justify-center gap-2" disabled={busy} type="submit">{verifying ? <><Loader2 size={16} className="animate-spin" aria-hidden="true" />Verifying…</> : 'Verify and sign in'}</button>
    </form>
    <div className="otp-meta">
      <button className="inline-flex items-center gap-1 text-stone-600 underline underline-offset-4" type="button" disabled={busy} onClick={onChangeEmail}><ArrowLeft size={14} aria-hidden="true" />Change email</button>
      <button className="inline-flex items-center gap-1 font-medium text-emerald-900 underline underline-offset-4 disabled:text-stone-500 disabled:no-underline" type="button" disabled={remaining > 0 || busy} onClick={async () => {
        setError(''); setNotice(''); setResending(true)
        try {
          const next = await resendOtp(challenge.challengeId); setChallenge(next); setResendAt(Date.now() + next.resendAfterSeconds * 1000); setNow(Date.now()); setCode(''); boxes.current?.focus(); setNotice('A new code has been requested. Use the latest email.')
        } catch (failure) {
          setError(authError(failure))
          if (failure instanceof ApiError && failure.retryAfterSeconds) { setResendAt(Date.now() + failure.retryAfterSeconds * 1000); setNow(Date.now()) }
        } finally { setResending(false) }
      }}><RotateCw size={13} aria-hidden="true" />{resending ? 'Requesting…' : remaining > 0 ? `Resend in ${clock(remaining)}` : 'Resend code'}</button>
    </div>
    <p className="mt-4 text-xs leading-relaxed text-stone-500">No code? Check the address and your spam folder, resend after the countdown, or contact your administrator.</p>
    {notice && <p className="mt-4 text-sm text-emerald-800" role="status">{notice}</p>}
  </>
}
