import React from "react"
import { render, act, waitFor } from '@testing-library/react'
import { it, expect, beforeEach } from 'vitest'
import { AuthProvider, useAuth } from '../context/AuthContext'

// Builds a structurally valid, base64url-encoded JWT (unsigned — signature is never validated by isTokenExpired)
function makeJwt(payload) {
  const enc = (obj) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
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
  sessionStorage.clear()
})

// --- login ---

it('login stores JWT successfully', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() => capturedAuth.login(token, 'admin'))
  expect(sessionStorage.getItem('token')).toBe(token)
})

it('login stores role successfully', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() => capturedAuth.login(token, 'admin'))
  expect(sessionStorage.getItem('role')).toBe('admin')
})

it('auth state updates after login', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() => capturedAuth.login(token, 'instructor'))
  expect(capturedAuth.token).toBe(token)
  expect(capturedAuth.role).toBe('instructor')
})

// --- logout ---

it('logout clears JWT', () => {
  const token = makeJwt({ sub: '123' })
  sessionStorage.setItem('token', token)
  sessionStorage.setItem('role', 'admin')
  renderProvider()
  act(() => capturedAuth.logout())
  expect(sessionStorage.getItem('token')).toBeNull()
})

it('logout clears role', () => {
  const token = makeJwt({ sub: '123' })
  sessionStorage.setItem('token', token)
  sessionStorage.setItem('role', 'admin')
  renderProvider()
  act(() => capturedAuth.logout())
  expect(sessionStorage.getItem('role')).toBeNull()
})

// --- refresh / restore ---

it('refresh restores JWT from sessionStorage', () => {
  const token = makeJwt({ sub: '123' })
  sessionStorage.setItem('token', token)
  renderProvider()
  expect(capturedAuth.token).toBe(token)
})

it('refresh restores role from sessionStorage', () => {
  sessionStorage.setItem('role', 'admin')
  renderProvider()
  expect(capturedAuth.role).toBe('admin')
})

// --- expired token ---

it('expired token invalidates session', async () => {
  const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 3600 })
  sessionStorage.setItem('token', expired)
  renderProvider()
  await waitFor(() => expect(capturedAuth.token).toBeNull())
})

it('expired token logs user out', async () => {
  const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 3600 })
  sessionStorage.setItem('token', expired)
  sessionStorage.setItem('role', 'admin')
  renderProvider()
  await waitFor(() => {
    expect(sessionStorage.getItem('token')).toBeNull()
    expect(sessionStorage.getItem('role')).toBeNull()
  })
})
