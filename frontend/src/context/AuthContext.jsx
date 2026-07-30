import React from "react"
import { createContext, useContext, useState, useEffect } from 'react'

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
// closes, and scoped per-tab so logging in as a different role/user in
// another tab doesn't clobber this one). Whichever storage a session was
// written to is also where it's read back from on the next mount.
function readStored(key) {
  return localStorage.getItem(key) ?? sessionStorage.getItem(key)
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

  useEffect(() => {
    if (token && isTokenExpired(token)) {
      logout()
    }
  }, [])

  function login(newToken, newRole, newUser = null, rememberMe = false) {
    const storage = rememberMe ? localStorage : sessionStorage
    const other = rememberMe ? sessionStorage : localStorage
    other.removeItem('token')
    other.removeItem('role')
    other.removeItem('user')
    storage.setItem('token', newToken)
    storage.setItem('role', newRole)
    storage.setItem('user', JSON.stringify(newUser))
    setToken(newToken)
    setRole(newRole)
    setUser(newUser)
  }

  function logout() {
    sessionStorage.removeItem('token')
    sessionStorage.removeItem('role')
    sessionStorage.removeItem('user')
    localStorage.removeItem('token')
    localStorage.removeItem('role')
    localStorage.removeItem('user')
    setToken(null)
    setRole(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ token, role, user, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
