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
  // session — logging in as a different role in another tab doesn't clobber
  // this one.
  const [token, setToken] = useState(() => sessionStorage.getItem('token'))
  const [role, setRole] = useState(() => sessionStorage.getItem('role'))

  useEffect(() => {
    if (token && isTokenExpired(token)) {
      logout()
    }
  }, [])

  function login(newToken, newRole) {
    sessionStorage.setItem('token', newToken)
    sessionStorage.setItem('role', newRole)
    setToken(newToken)
    setRole(newRole)
  }

  function logout() {
    sessionStorage.removeItem('token')
    sessionStorage.removeItem('role')
    setToken(null)
    setRole(null)
  }

  return (
    <AuthContext.Provider value={{ token, role, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
