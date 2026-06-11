import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { setUnauthorizedHandler } from './api/client'
import LoginPage from './pages/LoginPage'
import Layout from './components/Layout'

function AuthSetup() {
  const { logout } = useAuth()

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout()
      window.location.href = '/login'
    })
    return () => setUnauthorizedHandler(null)
  }, [logout])

  return null
}

export function ProtectedRoute() {
  const { token } = useAuth()
  return token ? <Outlet /> : <Navigate to="/login" replace />
}

export function AdminRoute() {
  const { token } = useAuth()
  if (!token) return <Navigate to="/login" replace />
  try {
    const { role } = JSON.parse(atob(token.split('.')[1]))
    return role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />
  } catch {
    return <Navigate to="/login" replace />
  }
}

function Dashboard() {
  return <h1>Dashboard</h1>
}

function Pair2() {
  return <h1>Pair 2</h1>
}

function Pair3() {
  return <h1>Pair 3</h1>
}

function Admin() {
  return <h1>Admin</h1>
}



export function AppRoutes() {
  return (

/* guard removed for /dashboard*/
/*
    <Routes>
  <Route path="/login" element={<LoginPage />} />
  <Route element={<Layout />}>
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/pair2" element={<Pair2 />} />
    <Route path="/pair3" element={<Pair3 />} />
    <Route element={<AdminRoute />}>
      <Route path="/admin" element={<Admin />} />
    </Route>
  </Route>
  <Route path="*" element={<Navigate to="/login" replace />} />
</Routes>
*/


<Routes>
  <Route path="/login" element={<LoginPage />} />
  <Route element={<ProtectedRoute />}>        // ← remove this line
    <Route element={<Layout />}>
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/pair2" element={<Pair2 />} />
      <Route path="/pair3" element={<Pair3 />} />
      <Route element={<AdminRoute />}>
        <Route path="/admin" element={<Admin />} />
      </Route>
    </Route>
  </Route>                                    // ← remove this line
  <Route path="*" element={<Navigate to="/login" replace />} />
</Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AuthSetup />
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
