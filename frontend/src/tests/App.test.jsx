import React from "react"
import { render, screen, fireEvent, act } from '@testing-library/react'
import { it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn(),
  },
  setUnauthorizedHandler: vi.fn(),
  setLegalNoticeRequiredHandler: vi.fn(),
}))

import App from '../App'
import { setUnauthorizedHandler } from '../api/client'

// Builds a structurally valid, base64url-encoded JWT (unsigned — signature is never validated by isTokenExpired)
function makeJwt(payload) {
  const enc = (obj) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

beforeEach(() => {
  sessionStorage.clear()
  vi.clearAllMocks()
})

afterEach(() => {
  window.history.pushState({}, '', '/')
})

// --- routing ---

it('unknown path redirects to /login', () => {
  window.history.pushState({}, '', '/unknown')
  render(<App />)
  expect(screen.getByLabelText('Email')).toBeInTheDocument()
})

it('/login renders the login form', () => {
  window.history.pushState({}, '', '/login')
  render(<App />)
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

it('/dashboard renders for an authenticated user', async () => {
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  sessionStorage.setItem('token', token)
  sessionStorage.setItem('role', 'admin')
  sessionStorage.setItem(
    'user',
    JSON.stringify({ legal_notice_accepted: true, legal_notice_version: '1.0' }),
  )
  window.history.pushState({}, '', '/dashboard')
  render(<App />)
  expect(
    await screen.findByRole('heading', { name: 'Administrator Overview' })
  ).toBeInTheDocument()
})

// --- AuthSetup ---

it('registers the 401 handler on mount', () => {
  render(<App />)
  expect(setUnauthorizedHandler).toHaveBeenCalledOnce()
})

it('401 handler clears auth when triggered', () => {
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  sessionStorage.setItem('token', token)
  sessionStorage.setItem('role', 'admin')

  let capturedHandler
  setUnauthorizedHandler.mockImplementationOnce((fn) => { capturedHandler = fn })

  render(<App />)
  act(() => capturedHandler())

  expect(sessionStorage.getItem('token')).toBeNull()
  expect(sessionStorage.getItem('role')).toBeNull()
  expect(window.location.pathname).toBe('/login')
})

// --- logout ---

it('logout button clears token from sessionStorage', () => {
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  sessionStorage.setItem('token', token)
  sessionStorage.setItem('role', 'admin')
  sessionStorage.setItem(
    'user',
    JSON.stringify({ legal_notice_accepted: true, legal_notice_version: '1.0' }),
  )
  window.history.pushState({}, '', '/dashboard')
  render(<App />)
  act(() => fireEvent.click(screen.getByRole('button', { name: 'Log out' })))
  expect(sessionStorage.getItem('token')).toBeNull()
})

it('logout button clears role from sessionStorage', () => {
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  sessionStorage.setItem('token', token)
  sessionStorage.setItem('role', 'admin')
  sessionStorage.setItem(
    'user',
    JSON.stringify({ legal_notice_accepted: true, legal_notice_version: '1.0' }),
  )
  window.history.pushState({}, '', '/dashboard')
  render(<App />)
  act(() => fireEvent.click(screen.getByRole('button', { name: 'Log out' })))
  expect(sessionStorage.getItem('role')).toBeNull()
})

it('redirects authenticated users without legal notice acceptance', () => {
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  sessionStorage.setItem('token', token)
  sessionStorage.setItem('role', 'admin')
  sessionStorage.setItem('user', JSON.stringify({ legal_notice_accepted: false }))
  window.history.pushState({}, '', '/dashboard')
  render(<App />)
  expect(screen.getByText(/Quick one-time step/i)).toBeInTheDocument()
})
