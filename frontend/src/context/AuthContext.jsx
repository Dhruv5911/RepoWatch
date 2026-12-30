import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import * as api from '../api'
import { clearToken, getToken, setToken } from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setTokenState] = useState(() => getToken())
  const [loading, setLoading] = useState(Boolean(getToken()))
  const hydratedTokenRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    if (!token) {
      setLoading(false)
      return
    }
    if (hydratedTokenRef.current === token) {
      hydratedTokenRef.current = null
      setLoading(false)
      return
    }
    setLoading(true)
    api
      .getMe()
      .then((u) => !cancelled && setUser(u))
      .catch(() => {
        if (!cancelled) {
          clearToken()
          setTokenState(null)
          setUser(null)
        }
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // only on mount / token change
  }, [token])

  const handleAuth = useCallback((res) => {
    hydratedTokenRef.current = res.access_token
    setToken(res.access_token)
    setUser(res.user)
    setTokenState(res.access_token)
    return res.user
  }, [])

  const login = useCallback(async (email, password) => handleAuth(await api.login({ email, password })), [handleAuth])

  const register = useCallback(
    async (name, email, password) => handleAuth(await api.register({ name, email, password })),
    [handleAuth],
  )

  const verifyRegisterOtp = useCallback(
    async (payload) => handleAuth(await api.verifyRegisterOtp(payload)),
    [handleAuth],
  )

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      /* token may already be invalid — clear locally regardless */
    }
    clearToken()
    setTokenState(null)
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    const u = await api.getMe()
    setUser(u)
    return u
  }, [])

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(token),
      login,
      register,
      verifyRegisterOtp,
      logout,
      refreshUser,
      setUser,
    }),
    [user, token, loading, login, register, verifyRegisterOtp, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
