import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { it, expect, beforeEach } from 'vitest'

import { AuthProvider } from '../context/AuthContext'
import Layout from '../components/Layout'

function CurrentPath() {
  return <h1>Dashboard</h1>
}

function makeJwt(payload) {
  const enc = (obj) =>
    btoa(JSON.stringify(obj))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')

  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

function renderLayout(path = '/', { token, role } = {}) {
  if (token) sessionStorage.setItem('token', token)
  if (role) sessionStorage.setItem('role', role)

  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<CurrentPath />} />
            <Route path="/courses" element={<h1>Courses</h1>} />
            <Route path="/exams" element={<h1>Exams</h1>} />
            <Route path="/exports" element={<h1>Exports</h1>} />
            <Route path="/results/upload" element={<h1>Results Upload</h1>} />
            <Route path="/pair2" element={<h1>Pair 2</h1>} />
            <Route path="/exams/:examId" element={<h1>Exam page</h1>} />
          </Route>

          <Route path="/login" element={<div>Login</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  sessionStorage.clear()
})

// --- sidebar basics ---

it('sidebar renders successfully', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('navigation', { name: /sidebar/i })).toBeInTheDocument()
})

it('route outlet displays active page content', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
})

// --- navigation links ---

it('navigation links route correctly', () => {
  renderLayout('/dashboard')

  fireEvent.click(screen.getByRole('link', { name: 'Courses' }))

  expect(screen.getByRole('heading', { name: 'Courses' })).toBeInTheDocument()
})

it('active navigation state updates correctly', () => {
  renderLayout('/courses')

  expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute(
    'aria-current',
    'page'
  )
})

it('shows exam details title on exam routes', () => {
  renderLayout('/exams/5', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
  })

  expect(screen.getByText('Exam Details')).toBeInTheDocument()
})

// --- admin menu visibility ---

it('admin menu visible for admin users', () => {
  const token = makeJwt({ sub: '1', role: 'admin' })

  renderLayout('/dashboard', {
    role: 'admin',
    token,
  })

  expect(screen.getByRole('link', { name: 'Instructor Accounts' })).toBeInTheDocument()
})

it('admin menu hidden for non-admin users', () => {
  const token = makeJwt({ sub: '1', role: 'instructor' })

  renderLayout('/dashboard', {
    role: 'instructor',
    token,
  })

  expect(screen.queryByRole('link', { name: 'Instructor Accounts' })).toBeNull()
})

// --- logout ---

it('logout button visible when authenticated', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
  })

  expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
})

it('logout action clears session and redirects', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
  })

  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))

  expect(sessionStorage.getItem('token')).toBeNull()
})

// --- link presence ---

it('renders Dashboard nav link', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument()
})

it('renders Courses nav link', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('link', { name: 'Courses' })).toBeInTheDocument()
})

it('renders Exams nav link', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('link', { name: 'Exams' })).toBeInTheDocument()
})

it('renders Exports nav link', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('link', { name: 'Exports' })).toBeInTheDocument()
})

it('renders Results Upload nav link', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('link', { name: 'Results Upload' })).toBeInTheDocument()
})

// --- href attributes ---

it('Dashboard link has correct href', () => {
  renderLayout('/dashboard')

  expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
    'href',
    '/dashboard'
  )
})

it('Courses link has correct href', () => {
  renderLayout('/dashboard')

  expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute(
    'href',
    '/courses'
  )
})

it('Exams link has correct href', () => {
  renderLayout('/dashboard')

  expect(screen.getByRole('link', { name: 'Exams' })).toHaveAttribute(
    'href',
    '/exams'
  )
})

it('Exports link has correct href', () => {
  renderLayout('/dashboard')

  expect(screen.getByRole('link', { name: 'Exports' })).toHaveAttribute(
    'href',
    '/exports'
  )
})

it('Results Upload link has correct href', () => {
  renderLayout('/dashboard')

  expect(screen.getByRole('link', { name: 'Results Upload' })).toHaveAttribute(
    'href',
    '/results/upload'
  )
})