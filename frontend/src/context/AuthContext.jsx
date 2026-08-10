import React from "react"
import { createContext, useContext, useState, useEffect, useRef } from 'react'

const AuthContext = createContext(null)

function isTokenExpired(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(part))
    return payload.exp != null && payload.exp * 1000 < Date.now()
  } catch {
    return true
  }
}

// "Remember me" persists the session in localStorage (survives closing the
// tab/browser) instead of the default sessionStorage (cleared when the tab
// closes, and scoped per-tab). sessionStorage is checked first: if this tab
// already has its own session (remembered or not), that always wins over
// whatever a *different* tab has since put in the shared localStorage — a
// fresh tab with no sessionStorage of its own is the only case that falls
// through to inherit a remembered login from localStorage.
function readStored(key) {
  return sessionStorage.getItem(key) ?? localStorage.getItem(key)
}

// Tracks which storage *this tab's* session actually lives in, so login()
// and logout() only ever touch that one. localStorage is shared by every
// tab, so blindly clearing "the other" storage (the original bug here) or
// clearing both on logout wipes out a remembered session that belongs to a
// completely different tab/account the moment either of them logs in or out.
function detectStorageType() {
  if (sessionStorage.getItem('token')) return 'session'
  if (localStorage.getItem('token')) return 'local'
  return null
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => readStored('token'))
  const [role, setRole] = useState(() => readStored('role'))
  const [user, setUser] = useState(() => {
    const stored = readStored('user')
    if (!stored) return null
    try {
      return JSON.parse(stored)
    } catch {
      return null
    }
  })
  const storageTypeRef = useRef(detectStorageType())
  // Mirrors `user` so updateUser() can build the next value and persist it
  // without waiting for a setState updater to run during a later render.
  const userRef = useRef(user)

  useEffect(() => {
    if (token && isTokenExpired(token)) {
      logout()
    }
  }, [])

  function login(newToken, newRole, newUser = null, rememberMe = false) {
    const storage = rememberMe ? localStorage : sessionStorage
    storage.setItem('token', newToken)
    storage.setItem('role', newRole)
    storage.setItem('user', JSON.stringify(newUser))
    storageTypeRef.current = rememberMe ? 'local' : 'session'
    userRef.current = newUser
    setToken(newToken)
    setRole(newRole)
    setUser(newUser)
  }

  function logout() {
    const storage = storageTypeRef.current === 'local' ? localStorage : sessionStorage
    storage.removeItem('token')
    storage.removeItem('role')
    storage.removeItem('user')
    storageTypeRef.current = null
    userRef.current = null
    setToken(null)
    setRole(null)
    setUser(null)
  }

  // Persists synchronously (like login()) rather than from inside a setUser
  // updater: callers such as the 403 legal-notice handler navigate away with
  // window.location right after this returns, and the page can unload before
  // a deferred updater would ever run -- leaving stale storage behind.
  function updateUser(patch) {
    const next = { ...(userRef.current || {}), ...patch }
    userRef.current = next
    const storage = storageTypeRef.current === 'local' ? localStorage : sessionStorage
    storage.setItem('user', JSON.stringify(next))
    setUser(next)
  }

  return (
    <AuthContext.Provider value={{ token, role, user, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
