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
  localStorage.clear()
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

// --- user object ---

it('login without a user argument does not crash a later remount', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() => capturedAuth.login(token, 'admin'))

  // Previously this stored the literal string "undefined", which threw a
  // SyntaxError out of JSON.parse on the next mount with no error boundary
  // to catch it.
  expect(() => renderProvider()).not.toThrow()
  expect(capturedAuth.user).toBeNull()
})

it('malformed stored user does not crash on mount', () => {
  sessionStorage.setItem('user', 'not valid json')
  expect(() => renderProvider()).not.toThrow()
  expect(capturedAuth.user).toBeNull()
})

it('login stores and restores the user object', () => {
  const token = makeJwt({ sub: '1' })
  const user = { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' }
  renderProvider()
  act(() => capturedAuth.login(token, 'instructor', user))
  expect(capturedAuth.user).toEqual(user)

  renderProvider()
  expect(capturedAuth.user).toEqual(user)
})

it('updateUser patches legal notice acceptance into session storage', () => {
  const token = makeJwt({ sub: '1' })
  const user = { legal_notice_accepted: false }
  renderProvider()
  act(() => capturedAuth.login(token, 'instructor', user))
  act(() =>
    capturedAuth.updateUser({
      legal_notice_accepted: true,
      legal_notice_version: '1.0',
    }),
  )
  expect(capturedAuth.user).toEqual({
    legal_notice_accepted: true,
    legal_notice_version: '1.0',
  })
  expect(JSON.parse(sessionStorage.getItem('user'))).toEqual({
    legal_notice_accepted: true,
    legal_notice_version: '1.0',
  })
})

it('updateUser writes storage before it returns, not on the next render', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() =>
    capturedAuth.login(token, 'instructor', {
      legal_notice_accepted: true,
      legal_notice_version: '1.0',
    }),
  )

  // The 403 legal-notice handler sets window.location right after this call,
  // so the cleared flag has to be in storage already — a write deferred to a
  // setUser updater can be lost when the page unloads first, leaving the SPA
  // gate convinced the notice is still accepted.
  act(() => {
    capturedAuth.updateUser({
      legal_notice_accepted: false,
      legal_notice_version: null,
    })
    expect(JSON.parse(sessionStorage.getItem('user'))).toEqual({
      legal_notice_accepted: false,
      legal_notice_version: null,
    })
  })
})

// --- remember me ---

it('login without rememberMe keeps using sessionStorage, not localStorage', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() => capturedAuth.login(token, 'instructor'))
  expect(sessionStorage.getItem('token')).toBe(token)
  expect(localStorage.getItem('token')).toBeNull()
})

it('login with rememberMe persists the session in localStorage', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() => capturedAuth.login(token, 'instructor', null, true))
  expect(localStorage.getItem('token')).toBe(token)
  expect(localStorage.getItem('role')).toBe('instructor')
  expect(sessionStorage.getItem('token')).toBeNull()
})

it('a remembered session survives a remount (simulating a new tab/browser restart)', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() => capturedAuth.login(token, 'instructor', null, true))

  renderProvider()
  expect(capturedAuth.token).toBe(token)
  expect(capturedAuth.role).toBe('instructor')
})

it('logout of a remembered session clears localStorage', () => {
  const token = makeJwt({ sub: '1' })
  renderProvider()
  act(() => capturedAuth.login(token, 'instructor', null, true))
  act(() => capturedAuth.logout())

  expect(localStorage.getItem('token')).toBeNull()
  expect(sessionStorage.getItem('token')).toBeNull()
})

it('logout of a non-remembered session does not touch a different tab\'s remembered session', () => {
  // Simulates two tabs sharing one localStorage: this tab's own session
  // lives in sessionStorage, while a *different* tab's remembered session
  // sits in localStorage. Logging out here must only clear this tab's own
  // session, not the other tab's — regression test for the bug where
  // logout() unconditionally wiped both storages.
  const rememberedToken = makeJwt({ sub: '1' })
  localStorage.setItem('token', rememberedToken)
  localStorage.setItem('role', 'instructor')

  const ownToken = makeJwt({ sub: '2' })
  sessionStorage.setItem('token', ownToken)
  sessionStorage.setItem('role', 'instructor')

  renderProvider()
  act(() => capturedAuth.logout())

  expect(sessionStorage.getItem('token')).toBeNull()
  expect(localStorage.getItem('token')).toBe(rememberedToken)
})

it('logging into a new account without rememberMe does not clear a different tab\'s remembered session', () => {
  // Simulates a second, brand-new tab: no sessionStorage of its own yet, so
  // it would normally inherit the first tab's remembered localStorage
  // session — but here it logs into a different account instead. That
  // login must only write to this tab's sessionStorage, not touch the
  // other tab's remembered localStorage session.
  const rememberedToken = makeJwt({ sub: '1' })
  localStorage.setItem('token', rememberedToken)
  localStorage.setItem('role', 'instructor')

  renderProvider()
  const newToken = makeJwt({ sub: '2' })
  act(() => capturedAuth.login(newToken, 'instructor'))

  expect(sessionStorage.getItem('token')).toBe(newToken)
  expect(localStorage.getItem('token')).toBe(rememberedToken)
})

it('a tab with its own session ignores a different tab\'s later remembered login on remount', () => {
  // This tab logged in without "remember me" (sessionStorage). Some other
  // tab then remembers a different account (localStorage). On remount
  // (e.g. a refresh), this tab must keep showing its own session instead
  // of being hijacked by the other tab's localStorage entry.
  const ownToken = makeJwt({ sub: '1' })
  sessionStorage.setItem('token', ownToken)
  sessionStorage.setItem('role', 'instructor')

  const otherToken = makeJwt({ sub: '2' })
  localStorage.setItem('token', otherToken)
  localStorage.setItem('role', 'instructor')

  renderProvider()
  expect(capturedAuth.token).toBe(ownToken)
})
