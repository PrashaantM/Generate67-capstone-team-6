import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { setUnauthorizedHandler } from './api/client'
import LoginPage from './pages/LoginPage'
import Layout from './components/Layout'
import AdminDashboard from './pages/AdminDashboard'
import InstructorAccounts from './pages/InstructorAccounts'
import Permissions from './pages/Permissions'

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
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const { role } = JSON.parse(atob(part))
    return role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />
  } catch {
    return <Navigate to="/login" replace />
  }
}

function Dashboard() {
  const { role } = useAuth()
  if (role === 'admin') return <AdminDashboard />
  return <h1>Dashboard</h1>
}

function Pair2() {
  return <h1>Pair 2</h1>
}

function Pair3() {
  return <h1>Pair 3</h1>
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/pair2" element={<Pair2 />} />
          <Route path="/pair3" element={<Pair3 />} />
          <Route element={<AdminRoute />}>
            <Route path="/admin/instructors" element={<InstructorAccounts />} />
            <Route path="/admin/permissions" element={<Permissions />} />
          </Route>
        </Route>
      </Route>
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



/*
Admin:
admin@example.com
password123

Instructor:
instructor@example.com
password123

Inactive account:
deactivated@example.com
password123

http://localhost:8000/api/v1/auth/login
*/