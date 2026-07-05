import React from "react"
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn(),
  },
  setUnauthorizedHandler: vi.fn(),
}))

import App from '../App'
import { setUnauthorizedHandler } from '../api/client'

function makeJwt(payload) {
  const enc = (obj) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

function mockWindowLocation(pathname = '/login') {
  const location = {
    pathname,
    href: pathname,
    assign: vi.fn(),
  }

  Object.defineProperty(window, 'location', {
    configurable: true,
    value: location,
  })

  return location
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  mockWindowLocation('/login')
  window.history.pushState({}, '', '/login')
})

afterEach(() => {
  window.history.pushState({}, '', '/login')
})

it('unknown path redirects to /login', async () => {
  window.history.pushState({}, '', '/unknown')
  render(<App />)

  await waitFor(() => {
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
  })
})

it('/login renders the login form', () => {
  window.history.pushState({}, '', '/login')
  render(<App />)
  expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument()
})

it('/dashboard renders for an authenticated user', async () => {
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  localStorage.setItem('token', token)
  localStorage.setItem('role', 'admin')
  window.history.pushState({}, '', '/dashboard')
  render(<App />)

  await waitFor(() => {
    expect(
      screen.getByRole('heading', { name: 'Administrator Overview' })
    ).toBeInTheDocument()
  })
})

it('registers the 401 handler on mount', () => {
  render(<App />)
  expect(setUnauthorizedHandler).toHaveBeenCalledOnce()
})

it('401 handler clears auth when triggered', async () => {
  const location = mockWindowLocation('/dashboard')
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  localStorage.setItem('token', token)
  localStorage.setItem('role', 'admin')

  let capturedHandler
  setUnauthorizedHandler.mockImplementationOnce((fn) => { capturedHandler = fn })

  window.history.pushState({}, '', '/dashboard')
  render(<App />)

  await act(async () => {
    capturedHandler()
  })

  expect(localStorage.getItem('token')).toBeNull()
  expect(localStorage.getItem('role')).toBeNull()
  expect(location.href).toBe('/login')
})

it('logout button clears token from localStorage', async () => {
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  localStorage.setItem('token', token)
  localStorage.setItem('role', 'admin')
  window.history.pushState({}, '', '/dashboard')
  render(<App />)

  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  })

  expect(localStorage.getItem('token')).toBeNull()
})

it('logout button clears role from localStorage', async () => {
  const token = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })
  localStorage.setItem('token', token)
  localStorage.setItem('role', 'admin')
  window.history.pushState({}, '', '/dashboard')
  render(<App />)

  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  })

  expect(localStorage.getItem('role')).toBeNull()
})
