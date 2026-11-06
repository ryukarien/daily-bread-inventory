import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { authenticate, restoreAccount, signOut as signOutAccount } from '../services/localDb'
import { isSupabaseConfigured } from '../services/supabaseClient'

const AuthContext = createContext(null)
const SESSION_KEY = 'daily-bread-session-v2'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    if (isSupabaseConfigured) return null
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { return null }
  })
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let active = true
    restoreAccount().then((account) => {
      if (active) {
        setUser(account)
        if (account) localStorage.setItem(SESSION_KEY, JSON.stringify(account))
        else localStorage.removeItem(SESSION_KEY)
      }
    }).catch((error) => {
      if (active) setAuthError(error.message || 'Could not restore the signed-in account.')
    })
    return () => { active = false }
  }, [])

  async function login(username, password) {
    const account = await authenticate(username, password)
    if (!account) throw new Error('That username or password is not correct.')
    setAuthError('')
    localStorage.setItem(SESSION_KEY, JSON.stringify(account))
    setUser(account)
    return account
  }

  async function logout() {
    localStorage.removeItem(SESSION_KEY)
    setUser(null)
    await signOutAccount()
  }

  const value = useMemo(() => ({ user, login, logout, authError }), [user, authError])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider.')
  return context
}

export function useReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => { setReady(true) }, [])
  return ready
}
