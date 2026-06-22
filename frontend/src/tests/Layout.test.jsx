import React from "react"
import { render, screen, fireEvent } from '@testing-library/react'
import { it, expect, beforeEach } from 'vitest'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import Layout from '../components/Layout'
import { AuthProvider } from '../context/AuthContext'

function makeJwt(payload) {
  const enc = (obj) => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

// Tracks current MemoryRouter location so tests can assert on navigation
function CurrentPath() {
  return <div data-testid="path">{useLocation().pathname}</div>
}

function renderLayout({ role = 'instructor', path = '/dashboard' } = {}) {
  localStorage.setItem('token', makeJwt({ sub: '123' }))
  localStorage.setItem('role', role)
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <CurrentPath />
        <Routes>
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<div>Dashboard Content</div>} />
            <Route path="/pair2" element={<div>Pair 2 Content</div>} />
            <Route path="/banks" element={<div>Question Banks Content</div>} />
            <Route path="/admin/instructors" element={<div>Admin Content</div>} />
          </Route>
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  )
}

beforeEach(() => localStorage.clear())

// --- sidebar ---

it('sidebar renders successfully', () => {
  renderLayout()
  expect(screen.getByRole('navigation', { name: 'Sidebar' })).toBeInTheDocument()
})

// --- outlet ---

it('route outlet displays active page content', () => {
  renderLayout({ path: '/dashboard' })
  expect(screen.getByText('Dashboard Content')).toBeInTheDocument()
})

// --- navigation links ---

it('navigation links route correctly', () => {
  renderLayout({ path: '/dashboard' })
  fireEvent.click(screen.getByRole('link', { name: 'Pair 2' }))
  expect(screen.getByText('Pair 2 Content')).toBeInTheDocument()
})

it('active navigation state updates correctly', () => {
  renderLayout({ path: '/dashboard' })
  expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
  fireEvent.click(screen.getByRole('link', { name: 'Pair 2' }))
  expect(screen.getByRole('link', { name: 'Pair 2' })).toHaveAttribute('aria-current', 'page')
})

// --- admin menu ---

it('admin menu visible for admin users', () => {
  renderLayout({ role: 'admin' })
  expect(screen.getByRole('link', { name: 'Instructor Accounts' })).toBeInTheDocument()
})

it('admin menu hidden for non-admin users', () => {
  renderLayout({ role: 'instructor' })
  expect(screen.queryByRole('link', { name: 'Instructor Accounts' })).not.toBeInTheDocument()
})

// --- logout ---

it('logout button visible when authenticated', () => {
  renderLayout()
  expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
})

it('logout action clears session and redirects', () => {
  renderLayout()
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  expect(localStorage.getItem('token')).toBeNull()
  expect(localStorage.getItem('role')).toBeNull()
  expect(screen.getByTestId('path')).toHaveTextContent('/login')
})
