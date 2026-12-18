import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { useAuth } from '../core/auth'
import { ApiError } from '../core/api'
import { Button, IconButton, Input } from '../components/ui'
import { Brand } from './welcome/Brand'
import { WorkspaceArt } from './welcome/WorkspaceArt'
import './welcome/auth.css'

export default function LoginPage({ register = false }: { register?: boolean }) {
  const auth = useAuth()
  const location = useLocation()
  const destination = (location.state as { from?: string } | null)?.from ?? '/'
  const [email, setEmail] = useState('')

  useEffect(() => {
    document.title = (register ? 'Create account' : 'Sign in') + ' · Northstar Workspace'
  }, [register])

  if (!auth.loading && auth.user) return <Navigate to={destination} replace />
  return <main className="ns-public ns-auth" data-register={register}>
    <header className="ns-auth-header">
      <Brand />
      <Link to="/" className="ns-back"><ArrowLeft size={16} />Back to home</Link>
    </header>
    <section className="ns-stage" aria-label="Northstar workspace illustration">
      <WorkspaceArt />
      <div className="ns-tagline" aria-hidden="true">
        <p>Your work, in <span>one place.</span></p>
        <span>Documents, notes, sheets, and whiteboards for your team.</span>
      </div>
    </section>
    <section className="ns-form-panel">
      <AccountForm key={register ? 'register' : 'login'} register={register} email={email} setEmail={setEmail} />
    </section>
  </main>
}

function AccountForm({ register, email, setEmail }: { register: boolean; email: string; setEmail: (email: string) => void }) {
  const auth = useAuth()
  const location = useLocation()
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password'))
    const workEmail = email.trim().toLowerCase()
    const displayName = String(data.get('displayName') ?? '').trim()
    const inviteCode = String(data.get('inviteCode') ?? '').trim()
    if (register) {
      if (!displayName) return setError('Enter your full name.')
      if (!inviteCode) return setError('Enter the code from your workspace administrator.')
      if (password.length < 12 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
        return setError('Choose a password that meets all the requirements below.')
      }
    }
    setError('')
    setSubmitting(true)
    try {
      if (register) await auth.register({ displayName, email: workEmail, inviteCode, password })
      else await auth.login(workEmail, password)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not reach Northstar. Check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return <div className="ns-form-content">
    <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
    <p>{register ? 'Use the invite code from your workspace administrator.' : 'Sign in to your Northstar workspace.'}</p>
    <form onSubmit={submit}>
      {error && <div role="alert" className="ns-form-error">{error}</div>}
      {register && <div className="ns-field">
        <label htmlFor="displayName">Full name</label>
        <div>
          <UserRound size={18} aria-hidden="true" />
          <Input id="displayName" name="displayName" autoComplete="name" placeholder="Your name" maxLength={100} required />
        </div>
      </div>}
      <div className="ns-field">
        <label htmlFor="email">Work email</label>
        <div>
          <Mail size={18} aria-hidden="true" />
          <Input id="email" name="email" type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)}
            placeholder="you@company.com" maxLength={254} required />
        </div>
      </div>
      {register && <div className="ns-field">
        <label htmlFor="inviteCode">Invite code</label>
        <div>
          <KeyRound size={18} aria-hidden="true" />
          <Input id="inviteCode" name="inviteCode" placeholder="Paste your invite code" autoComplete="one-time-code"
            spellCheck={false} autoCapitalize="none" maxLength={64} required />
        </div>
      </div>}
      <div className="ns-field">
        <label htmlFor="password">Password</label>
        <div>
          <LockKeyhole size={18} aria-hidden="true" />
          <Input id="password" name="password" type={visible ? 'text' : 'password'} maxLength={200} required
            autoComplete={register ? 'new-password' : 'current-password'} placeholder={register ? 'Create a password' : 'Enter your password'}
            aria-describedby={register ? 'password-hint' : undefined} />
          <IconButton label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </IconButton>
        </div>
        {register && <small id="password-hint">Use 12 or more characters with uppercase and lowercase letters, a number, and a symbol.</small>}
      </div>
      <Button type="submit" loading={submitting} className="ns-action ns-primary">
        {register ? 'Create account' : 'Sign in'} <ArrowRight size={18} aria-hidden="true" />
      </Button>
    </form>
    <div className="ns-alternate">
      {register ? 'Already have an account?' : 'New to Northstar?'}{' '}
      <Link to={register ? '/login' : '/register'} state={location.state}>{register ? 'Sign in' : 'Create an account'}</Link>
    </div>
  </div>
}
