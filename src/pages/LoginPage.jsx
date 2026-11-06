import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { LockKeyhole } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { isSupabaseConfigured } from '../services/supabaseClient'

export default function LoginPage() {
  const { user, login, authError } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : '/sale'} replace />

  async function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const account = await login(username, password)
      navigate(account.role === 'admin' ? '/admin' : '/sale')
    } catch (loginError) {
      setError(loginError.message)
    } finally { setBusy(false) }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <img src="./logo.svg" alt="Daily Bread toast mascot and DB logo" className="login-logo" />
        <h1>Welcome to Daily Bread</h1>
        <p className="muted">Sign in to manage today's shop.</p>
        {authError && <p className="form-error" role="alert">{authError}</p>}
        <form className="login-form" onSubmit={submit}>
          <label htmlFor="username">Username</label>
          <input id="username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="@yourusername" required />
          <label htmlFor="password">Password</label>
          <input id="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary login-submit" type="submit" disabled={busy}><LockKeyhole size={19} />{busy ? 'Signing in…' : 'Log in'}</button>
        </form>
        <p className="local-note">
          {isSupabaseConfigured
            ? 'Shared Supabase storage is configured. Sales and stock sync across devices.'
            : 'Your shop data is saved on this device.'}
        </p>
      </section>
    </main>
  )
}
