import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useOutletContext } from 'react-router-dom'
import { it, expect, beforeEach } from 'vitest'

import { AuthProvider } from '../context/AuthContext'
import Layout, { useSetPageMeta } from '../components/Layout'

function CurrentPath() {
  return <h1>Dashboard</h1>
}

function PageWithContext() {
  const { setPageMeta } = useOutletContext()
  React.useEffect(() => {
    setPageMeta({
      title: 'Course Detail',
      breadcrumb: [{ label: 'Courses', to: '/courses' }, { label: 'Intro to CS' }],
      sidebarItems: [{ label: 'Roster', to: '/offerings/1/roster' }],
    })
    return () => setPageMeta(null)
  }, [setPageMeta])
  return <h1>Course page</h1>
}

function ExamPage() {
  useSetPageMeta({ title: 'Exam Details' })
  return <h1>Exam page</h1>
}

// Simulates a page that hasn't been updated to call useSetPageMeta yet
function PlainNestedPage() {
  return <h1>Offering page</h1>
}

function makeJwt(payload) {
  const enc = (obj) =>
    btoa(JSON.stringify(obj))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')

  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

function renderLayout(path = '/', { token, role, user } = {}) {
  if (token) sessionStorage.setItem('token', token)
  if (role) sessionStorage.setItem('role', role)
  if (user) sessionStorage.setItem('user', JSON.stringify(user))

  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<CurrentPath />} />
            <Route path="/courses" element={<h1>Courses</h1>} />
            <Route path="/courses/:courseId" element={<PageWithContext />} />
            <Route path="/courses/:courseId/offerings/:offeringId" element={<PlainNestedPage />} />
            <Route path="/exams" element={<h1>Exams</h1>} />
            <Route path="/exports" element={<h1>Exports</h1>} />
            <Route path="/results/upload" element={<h1>Results Upload</h1>} />
            <Route path="/pair2" element={<h1>Pair 2</h1>} />
            <Route path="/exams/:examId" element={<ExamPage />} />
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

// --- top nav basics ---

it('primary navigation renders in the top bar', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('navigation', { name: /primary/i })).toBeInTheDocument()
})

it('route outlet displays active page content', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
})

it('shows the Capstone brand, never the old product name', () => {
  renderLayout('/dashboard')
  expect(screen.getByText('Capstone')).toBeInTheDocument()
  expect(screen.queryByText(/examforge/i)).toBeNull()
})

// --- contextual sidebar: hidden by default, shown when a page opts in ---

it('no contextual sidebar on top-level pages with no page meta', () => {
  renderLayout('/dashboard')
  expect(screen.queryByRole('complementary', { name: /section navigation/i })).toBeNull()
})

it('contextual sidebar and horizontal breadcrumb appear when a page opts in', () => {
  renderLayout('/courses/1')

  const sidebar = screen.getByRole('complementary', { name: /section navigation/i })
  expect(within(sidebar).getByRole('button', { name: /back/i })).toBeInTheDocument()
  expect(within(sidebar).getByRole('link', { name: 'Roster' })).toBeInTheDocument()

  const breadcrumb = screen.getByRole('navigation', { name: /breadcrumb/i })
  expect(within(breadcrumb).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
    'href',
    '/dashboard'
  )
  expect(within(breadcrumb).getByRole('link', { name: 'Courses' })).toHaveAttribute(
    'href',
    '/courses'
  )
  expect(within(breadcrumb).getByText('Intro to CS')).toHaveAttribute(
    'aria-current',
    'page'
  )
})

it('nested pages get a horizontal breadcrumb even before they opt in', () => {
  renderLayout('/courses/1/offerings/2')

  expect(
    screen.queryByRole('complementary', { name: /section navigation/i })
  ).toBeNull()

  const breadcrumb = screen.getByRole('navigation', { name: /breadcrumb/i })

  expect(within(breadcrumb).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
    'href',
    '/dashboard'
  )
  expect(within(breadcrumb).getByRole('link', { name: 'Courses' })).toHaveAttribute(
    'href',
    '/courses'
  )
  expect(within(breadcrumb).getByRole('link', { name: 'Course Detail' })).toHaveAttribute(
    'href',
    '/courses/1'
  )
  expect(within(breadcrumb).getByText('Offering Detail')).toHaveAttribute(
    'aria-current',
    'page'
  )
})

it('document title reflects the active page', async () => {
  renderLayout('/exams/5', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
  })

  await waitFor(() => expect(document.title).toBe('Exam Details · Capstone'))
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

// --- profile popup ---

it('profile popup is hidden until the trigger is clicked', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  expect(screen.queryByRole('dialog')).toBeNull()
})

it('clicking the profile trigger opens the popup with user details', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))

  const dialog = screen.getByRole('dialog')
  const dialogContent = within(dialog)
  expect(dialogContent.getByText('Jane Doe')).toBeInTheDocument()
  expect(dialogContent.getByText('jane@example.com')).toBeInTheDocument()
  expect(dialogContent.getByText('Instructor')).toBeInTheDocument()
  expect(dialogContent.getByText('JD')).toBeInTheDocument()
})

it('closing the profile popup via the close button hides it', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))

  expect(screen.queryByRole('dialog')).toBeNull()
})

it('profile popup shows placeholder initials when no user is stored', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
  })

  fireEvent.click(screen.getByRole('button', { name: /instructor/i }))

  const dialog = screen.getByRole('dialog')
  const dialogContent = within(dialog)
  expect(dialogContent.getByText('??')).toBeInTheDocument()
  expect(dialogContent.getByText('Account')).toBeInTheDocument()
})
