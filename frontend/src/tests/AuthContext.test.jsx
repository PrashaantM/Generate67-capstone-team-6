import { render, act, waitFor } from '@testing-library/react'
import { it, expect, beforeEach } from 'vitest'
import { AuthProvider, useAuth } from '../context/AuthContext'

// Builds a fake but structurally valid JWT so isTokenExpired can decode it
function makeJwt(payload) {
  const enc = (obj) => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

let capturedAuth

function TestConsumer() {
  capturedAuth = useAuth()
  return null
}

function renderProvider() {
  render(
    <AuthProvider>
      <TestConsumer />
    </AuthProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
})

// --- login ---

it('login stores JWT successfully', () => {
  renderProvider()
  act(() => capturedAuth.login('test-jwt', 'admin'))
  expect(localStorage.getItem('token')).toBe('test-jwt')
})

it('login stores role successfully', () => {
  renderProvider()
  act(() => capturedAuth.login('test-jwt', 'admin'))
  expect(localStorage.getItem('role')).toBe('admin')
})

it('auth state updates after login', () => {
  renderProvider()
  act(() => capturedAuth.login('test-jwt', 'instructor'))
  expect(capturedAuth.token).toBe('test-jwt')
  expect(capturedAuth.role).toBe('instructor')
})

// --- logout ---

it('logout clears JWT', () => {
  const token = makeJwt({ sub: '123' })
  localStorage.setItem('token', token)
  localStorage.setItem('role', 'admin')
  renderProvider()
  act(() => capturedAuth.logout())
  expect(localStorage.getItem('token')).toBeNull()
})

it('logout clears role', () => {
  const token = makeJwt({ sub: '123' })
  localStorage.setItem('token', token)
  localStorage.setItem('role', 'admin')
  renderProvider()
  act(() => capturedAuth.logout())
  expect(localStorage.getItem('role')).toBeNull()
})

// --- refresh / restore ---

it('refresh restores JWT from localStorage', () => {
  const token = makeJwt({ sub: '123' })
  localStorage.setItem('token', token)
  renderProvider()
  expect(capturedAuth.token).toBe(token)
})

it('refresh restores role from localStorage', () => {
  localStorage.setItem('role', 'admin')
  renderProvider()
  expect(capturedAuth.role).toBe('admin')
})

// --- expired token ---

it('expired token invalidates session', async () => {
  const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 3600 })
  localStorage.setItem('token', expired)
  renderProvider()
  await waitFor(() => expect(capturedAuth.token).toBeNull())
})

it('expired token logs user out', async () => {
  const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 3600 })
  localStorage.setItem('token', expired)
  localStorage.setItem('role', 'admin')
  renderProvider()
  await waitFor(() => {
    expect(localStorage.getItem('token')).toBeNull()
    expect(localStorage.getItem('role')).toBeNull()
  })
})
