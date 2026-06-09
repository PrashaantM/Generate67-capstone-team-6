import { render, screen } from '@testing-library/react'
import { it, expect, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../context/AuthContext'
import { AppRoutes } from '../App'

function makeJwt(payload) {
  const enc = (obj) => btoa(JSON.stringify(obj))
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

function renderAt(path, { token, role } = {}) {
  if (token) localStorage.setItem('token', token)
  if (role) localStorage.setItem('role', role)
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  )
}

beforeEach(() => localStorage.clear())

// --- login route ---

it('login route renders successfully', () => {
  renderAt('/login')
  expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument()
})

// --- protected routes ---

it('authenticated users can access protected routes', () => {
  renderAt('/dashboard', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
})

it('unauthenticated users are redirected to login', () => {
  renderAt('/dashboard')
  expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument()
})

it('unauthorized access redirects correctly', () => {
  renderAt('/pair2')
  expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument()
})

// --- admin route ---

it('admin users can access admin routes', () => {
  // role must be in JWT payload — AdminRoute reads from signed token, not localStorage
  renderAt('/admin', { token: makeJwt({ sub: '1', role: 'admin' }), role: 'admin' })
  expect(screen.getByRole('heading', { name: 'Admin' })).toBeInTheDocument()
})

it('non-admin users are denied access to admin routes', () => {
  renderAt('/admin', { token: makeJwt({ sub: '1', role: 'instructor' }), role: 'instructor' })
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
})

it('authenticated users visiting /login are redirected to dashboard', () => {
  renderAt('/login', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
})

// --- placeholder routes ---

it('Pair 2 placeholder route renders', () => {
  renderAt('/pair2', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(screen.getByRole('heading', { name: 'Pair 2' })).toBeInTheDocument()
})

it('Pair 3 placeholder route renders', () => {
  renderAt('/pair3', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(screen.getByRole('heading', { name: 'Pair 3' })).toBeInTheDocument()
})
