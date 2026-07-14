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

export function AuthProvider({ children }) {
  // sessionStorage (not localStorage) so each browser tab holds its own
  // session — logging in as a different role/user in another tab doesn't
  // clobber this one.
  const [token, setToken] = useState(() => sessionStorage.getItem('token'))
  const [role, setRole] = useState(() => sessionStorage.getItem('role'))
  const [user, setUser] = useState(() => {
    const stored = sessionStorage.getItem('user')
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

  function login(newToken, newRole, newUser = null) {
    sessionStorage.setItem('token', newToken)
    sessionStorage.setItem('role', newRole)
    sessionStorage.setItem('user', JSON.stringify(newUser))
    setToken(newToken)
    setRole(newRole)
    setUser(newUser)
  }

  function logout() {
    sessionStorage.removeItem('token')
    sessionStorage.removeItem('role')
    sessionStorage.removeItem('user')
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
