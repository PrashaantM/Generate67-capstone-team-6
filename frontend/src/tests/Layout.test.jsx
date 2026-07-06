import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { it, expect, beforeEach } from 'vitest'

import { AuthProvider } from '../context/AuthContext'
import Layout from '../components/Layout'

function CurrentPath () {
  return <h1>Dashboard</h1>
}

function makeJwt (payload) {
  const enc = (obj) =>
    btoa(JSON.stringify(obj))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')

  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

function renderLayout (path = '/', { token, role } = {}) {
  if (token) localStorage.setItem('token', token)
  if (role)  localStorage.setItem('role', role)

  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>

        <Routes>
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<CurrentPath />} />
            <Route path="/courses"   element={<h1>Courses</h1>} />
            <Route path="/pair2"    element={<h1>Pair 2</h1>} />
            <Route path="/banks"    element={<h1>Question Banks</h1>} />
            <Route path="/exams/:examId" element={<h1>Exam page</h1>} />
          </Route>
          <Route path="/login" element={<div>Login</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  )
}

beforeEach(() => localStorage.clear?.())

// --- sidebar basics ---

it('sidebar renders successfully', () => {
  renderLayout('/dashboard')
  expect(screen.getAllByRole('navigation', { name: /sidebar/i })[0]).toBeInTheDocument()
})



it('route outlet displays active page content', () => {
  renderLayout('/dashboard')
  expect(screen.getAllByRole('heading', { name: 'Dashboard' })[0]).toBeInTheDocument()
})

// --- navigation links ---

it('navigation links route correctly', () => {
  renderLayout('/dashboard')
  fireEvent.click(screen.getAllByRole('link', { name: 'Courses' })[0])
  expect(screen.getAllByRole('heading', { name: 'Courses' })[0]).toBeInTheDocument()
})

it('active navigation state updates correctly', () => {
  renderLayout('/courses')
  expect(screen.getAllByRole('link', { name: 'Courses' })[0]).toHaveAttribute('aria-current', 'page')
})

it('shows exam details title on exam routes', () => {
  renderLayout('/exams/5', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(screen.getByText('Exam Details')).toBeInTheDocument()
})

// --- admin menu visibility ---

it('admin menu visible for admin users', () => {
  const token = makeJwt({ sub: '1', role: 'admin' })

  renderLayout('/dashboard', {
    role: 'admin',
    token,
  })

  expect(
    screen.getByRole('link', { name: 'Instructor Accounts' })
  ).toBeInTheDocument()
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
  renderLayout('/dashboard', { token: 't', role: 'instructor' })
  expect(screen.getAllByRole('button', { name: 'Log out' })[0]).toBeInTheDocument()
})

it('logout action clears session and redirects', () => {
  renderLayout('/dashboard', { token: 't', role: 'instructor' })
  fireEvent.click(screen.getAllByRole('button', { name: 'Log out' })[0])
  expect(localStorage.getItem('token')).toBeNull()

})
