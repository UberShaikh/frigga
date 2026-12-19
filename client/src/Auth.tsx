import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { api, ApiError, messageFor } from './api'
import type { User } from './types'
import styles from './App.module.css'

export function Brand() {
  return (
    <span className={styles.brand}>
      <svg aria-hidden="true" viewBox="0 0 32 32" width="30" height="30">
        <rect width="32" height="32" rx="8" fill="var(--action)" />
        <path d="m6.5 13 5.5 5.5 9-10 M11 19.5 15.5 24l10-11.5" fill="none"
          stroke="var(--on-action)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      ReCheck
    </span>
  )
}

type AuthProps = {
  expired?: boolean
  accountChanged?: boolean
  onSuccess: (user: User) => void
}

export function Auth({ expired, accountChanged, onSuccess }: AuthProps) {
  const [register, setRegister] = useState(false)
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    setPending(true)
    setError('')
    setFields({})
    try {
      const user = await api<User>(register ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: { email: data.get('email'), password: data.get('password') },
      })
      onSuccess(user)
    } catch (failure) {
      const invalid = failure instanceof ApiError && failure.code === 'DUPLICATE_EMAIL'
        ? { email: failure.message }
        : failure instanceof ApiError ? failure.fields : undefined
      if (invalid?.email || invalid?.password) {
        setFields(invalid)
        const first = form.elements.namedItem(invalid.email ? 'email' : 'password')
        if (first instanceof HTMLInputElement) first.focus()
      } else {
        setError(messageFor(failure))
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <main className={styles.auth}>
      <section className={`panel ${styles.card}`}>
        <Brand />
        <h1>{register ? 'Create your account' : 'Sign in'}</h1>
        <p className="muted">
          {accountChanged ? 'The active account changed. Sign back into the original account to recover this draft.'
            : expired ? 'Your session expired. Sign in with the same account to keep your draft.'
            : register ? 'Start a private workspace for your bug reports.'
            : 'Track bugs and verify fixes across builds.'}
        </p>
        <form onSubmit={submit} className={styles.credentials}>
          <div>
            <label htmlFor="email">Email</label>
            <input className="field" id="email" name="email" type="email" autoComplete="username"
              required maxLength={254} readOnly={pending}
              aria-invalid={!!fields.email} aria-describedby={fields.email ? 'email-error' : undefined} />
            {fields.email && <p className="error" role="alert" id="email-error">{fields.email}</p>}
          </div>
          <div>
            <label htmlFor="password">Password</label>
            <div className={styles.password}>
              <input key={register ? 'new' : 'current'} className="field" id="password" name="password"
                type={visible ? 'text' : 'password'}
                autoComplete={register ? 'new-password' : 'current-password'} readOnly={pending}
                required minLength={register ? 10 : undefined} maxLength={128} aria-invalid={!!fields.password}
                aria-describedby={fields.password ? 'password-error' : register ? 'password-hint' : undefined} />
              <button type="button" className={styles.peek} onClick={() => setVisible(!visible)}
                aria-label={visible ? 'Hide password' : 'Show password'}>
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {register && <p id="password-hint" className="muted">Use at least 10 characters.</p>}
            {fields.password && <p className="error" role="alert" id="password-error">{fields.password}</p>}
          </div>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="button primary" disabled={pending}>
            {pending ? (register ? 'Creating account…' : 'Signing in…') : (register ? 'Create account' : 'Sign in')}
          </button>
        </form>
        {accountChanged && (
          <a href="/" className="link">Discard this draft and open the active workspace</a>
        )}
        {!expired && (
          <p className={styles.switchAuth}>
            {register ? 'Already have an account?' : 'New to ReCheck?'}{' '}
            <button className="link" disabled={pending} onClick={() => {
              setRegister(!register)
              setVisible(false)
              setError('')
              setFields({})
            }}>{register ? 'Sign in' : 'Create account'}</button>
          </p>
        )}
      </section>
    </main>
  )
}
