import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useOutletContext } from 'react-router-dom'
import { it, expect, beforeEach } from 'vitest'

import { AuthProvider } from '../context/AuthContext'
import { ThemeProvider } from '../context/ThemeContext'
import { NotificationProvider } from '../context/NotificationContext'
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
      <ThemeProvider>
        <NotificationProvider>
          <AuthProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<h1>Home</h1>} />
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
        </NotificationProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
})

// --- top nav basics ---

it('teaching assistants see limited nav without question banks or admin links', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '9', role: 'ta' }),
    role: 'ta',
    user: {
      first_name: 'Teaching',
      last_name: 'Assistant',
      email: 'ta@example.com',
      role: 'ta',
    },
  })

  expect(screen.getAllByText('Teaching Assistant').length).toBeGreaterThan(0)
  expect(screen.getByRole('link', { name: 'Courses' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Exams' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Exports' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Question Banks' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Instructor Accounts' })).toBeNull()
})

it('route outlet displays active page content', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
})

it('shows the Generate67 brand, never the old product name', () => {
  renderLayout('/dashboard')
  expect(screen.getByText('Generate67')).toBeInTheDocument()
  expect(screen.queryByText(/examforge/i)).toBeNull()
  expect(screen.queryByText('Capstone')).toBeNull()
})

it('brand logo link returns instructors to the Courses home page', () => {
  renderLayout('/exams', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: {
      first_name: 'Instructor',
      last_name: 'User',
      email: 'instructor@example.com',
      role: 'instructor',
    },
  })

  const homeLink = screen.getByRole('link', { name: 'Go to home' })
  expect(homeLink).toHaveAttribute('href', '/')
  fireEvent.click(homeLink)
  expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument()
})

it('brand logo link returns teaching assistants to the Courses home page', () => {
  renderLayout('/exams', {
    token: makeJwt({ sub: '9', role: 'ta' }),
    role: 'ta',
    user: {
      first_name: 'Teaching',
      last_name: 'Assistant',
      email: 'ta@example.com',
      role: 'ta',
    },
  })

  const homeLink = screen.getByRole('link', { name: 'Go to home' })
  expect(homeLink).toHaveAttribute('href', '/')
  fireEvent.click(homeLink)
  expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument()
})

it('brand logo link returns admins to the admin dashboard', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '2', role: 'admin' }),
    role: 'admin',
    user: {
      first_name: 'Admin',
      last_name: 'User',
      email: 'admin@example.com',
      role: 'admin',
    },
  })

  const homeLink = screen.getByRole('link', { name: 'Go to home' })
  expect(homeLink).toHaveAttribute('href', '/dashboard')
  fireEvent.click(homeLink)
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
})

// --- contextual sidebar: hidden by default, shown when a page opts in ---

it('no contextual sidebar on top-level pages with no page meta', () => {
  renderLayout('/dashboard')
  expect(screen.queryByRole('complementary', { name: /section navigation/i })).toBeNull()
})

it('contextual sidebar with breadcrumb and back button appears when a page opts in', () => {
  renderLayout('/courses/1')

  const sidebar = screen.getByRole('complementary', { name: /section navigation/i })
  expect(within(sidebar).getByRole('button', { name: /back/i })).toBeInTheDocument()
  expect(within(sidebar).getByRole('link', { name: 'Courses' })).toBeInTheDocument()
  expect(within(sidebar).getByText('Intro to CS')).toBeInTheDocument()
  expect(within(sidebar).getByRole('link', { name: 'Roster' })).toBeInTheDocument()
})

it('nested pages get a back button and a generic breadcrumb even before they opt in', () => {
  renderLayout('/courses/1/offerings/2')

  const sidebar = screen.getByRole('complementary', { name: /section navigation/i })
  expect(within(sidebar).getByRole('button', { name: /back/i })).toBeInTheDocument()
  expect(within(sidebar).getByRole('link', { name: 'Courses' })).toBeInTheDocument()

  const courseDetailsCrumb = within(sidebar).getByRole('link', { name: 'Back to Course Details' })
  expect(courseDetailsCrumb).toBeInTheDocument()
  fireEvent.click(courseDetailsCrumb)
  expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument()
})


it('document title reflects the active page', async () => {
  renderLayout('/exams/5', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
  })

  await waitFor(() => expect(document.title).toBe('Exam Details · Generate67'))
})

// --- navigation links ---

it('the Courses link resets to the home dashboard', () => {
  renderLayout('/dashboard')

  fireEvent.click(screen.getByRole('link', { name: 'Courses' }))

  expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument()
})

it('active navigation state updates correctly', () => {
  renderLayout('/')

  expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute(
    'aria-current',
    'page'
  )
})

it('the Courses link is not marked active on other pages', () => {
  renderLayout('/dashboard')

  expect(screen.getByRole('link', { name: 'Courses' })).not.toHaveAttribute('aria-current')
})

// --- top-bar nav links (formerly the hamburger menu) ---

it('primary nav contains Exams, Question Banks, and Exports for instructors, in order', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
  })

  const primaryNav = screen.getByRole('navigation', { name: /primary/i })
  const links = within(primaryNav).getAllByRole('link')

  expect(links.map((link) => link.textContent)).toEqual(['Courses', 'Exams', 'Question Banks', 'Exports'])
  expect(within(primaryNav).getByRole('link', { name: 'Exams' })).toHaveAttribute('href', '/exams')
  expect(within(primaryNav).getByRole('link', { name: 'Question Banks' })).toHaveAttribute('href', '/question-banks')
  expect(within(primaryNav).getByRole('link', { name: 'Exports' })).toHaveAttribute('href', '/exports')
})

it('Help & Onboarding is inside the profile popup, not the primary nav', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  const primaryNav = screen.getByRole('navigation', { name: /primary/i })
  expect(within(primaryNav).queryByText('Help & Onboarding')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByRole('button', { name: /help & onboarding/i })).toBeInTheDocument()
})

// --- admin nav visibility ---

it('admin nav links visible for admin users', () => {
  const token = makeJwt({ sub: '1', role: 'admin' })

  renderLayout('/dashboard', {
    role: 'admin',
    token,
  })

  const primaryNav = screen.getByRole('navigation', { name: /primary/i })
  expect(within(primaryNav).getByRole('link', { name: 'Overview' })).toBeInTheDocument()
  expect(within(primaryNav).getByRole('link', { name: 'Instructor Accounts' })).toBeInTheDocument()
  expect(within(primaryNav).getByRole('link', { name: 'Audit Logs' })).toBeInTheDocument()
  expect(within(primaryNav).getByRole('link', { name: 'Privacy & Retention' })).toHaveAttribute(
    'href',
    '/admin/retention',
  )
  expect(within(primaryNav).queryByRole('link', { name: 'Admin Accounts' })).toBeNull()
  expect(within(primaryNav).queryByRole('link', { name: 'Courses' })).toBeNull()
})

it('admin nav links hidden for non-admin users', () => {
  const token = makeJwt({ sub: '1', role: 'instructor' })

  renderLayout('/dashboard', {
    role: 'instructor',
    token,
  })

  const primaryNav = screen.getByRole('navigation', { name: /primary/i })
  expect(within(primaryNav).queryByRole('link', { name: 'Instructor Accounts' })).toBeNull()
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

it('renders Courses nav link', () => {
  renderLayout('/dashboard')
  expect(screen.getByRole('link', { name: 'Courses' })).toBeInTheDocument()
})

it('does not render Results Upload anywhere in navigation', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
  })
  const primaryNav = screen.getByRole('navigation', { name: /primary/i })
  expect(within(primaryNav).queryByRole('link', { name: 'Results Upload' })).not.toBeInTheDocument()
})

// --- href attributes ---

it('Courses link has correct href', () => {
  renderLayout('/dashboard')

  expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute(
    'href',
    '/'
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

// --- theme ---

it('defaults to the light theme and applies it to the document element when nothing is stored', () => {
  renderLayout('/dashboard')

  expect(document.documentElement.getAttribute('data-theme')).toBe('light')
})

it('restores the theme stored in localStorage on mount', () => {
  localStorage.setItem('theme', 'dark')

  renderLayout('/dashboard')

  expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
})

it('falls back to the light theme when localStorage holds an unrecognized value', () => {
  localStorage.setItem('theme', 'neon')

  renderLayout('/dashboard')

  expect(document.documentElement.getAttribute('data-theme')).toBe('light')
})

it('the profile popup exposes a theme radiogroup with the active theme checked', () => {
  localStorage.setItem('theme', 'grey')

  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  const radiogroup = within(screen.getByRole('dialog')).getByRole('radiogroup', { name: /theme/i })

  expect(within(radiogroup).getByRole('radio', { name: /grey mode/i })).toHaveAttribute('aria-checked', 'true')
  expect(within(radiogroup).getByRole('radio', { name: /light mode/i })).toHaveAttribute('aria-checked', 'false')
  expect(within(radiogroup).getByRole('radio', { name: /dark mode/i })).toHaveAttribute('aria-checked', 'false')
})

it('selecting a theme option updates the document element and persists the choice to localStorage', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  fireEvent.click(screen.getByRole('radio', { name: /dark mode/i }))

  expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  expect(localStorage.getItem('theme')).toBe('dark')
  expect(screen.getByRole('radio', { name: /dark mode/i })).toHaveAttribute('aria-checked', 'true')
})

it('switching to a new theme unchecks the previously active option', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  expect(screen.getByRole('radio', { name: /light mode/i })).toHaveAttribute('aria-checked', 'true')

  fireEvent.click(screen.getByRole('radio', { name: /grey mode/i }))

  expect(screen.getByRole('radio', { name: /grey mode/i })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('radio', { name: /light mode/i })).toHaveAttribute('aria-checked', 'false')
  expect(document.documentElement.getAttribute('data-theme')).toBe('grey')
})

it('the selected theme survives closing and reopening the profile popup', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  fireEvent.click(screen.getByRole('radio', { name: /dark mode/i }))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))

  expect(screen.getByRole('radio', { name: /dark mode/i })).toHaveAttribute('aria-checked', 'true')
})

// --- theme radiogroup keyboard behaviour ---

it('only the checked theme option sits in the tab order (roving tabindex)', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))

  expect(screen.getByRole('radio', { name: /light mode/i })).toHaveAttribute('tabindex', '0')
  expect(screen.getByRole('radio', { name: /dark mode/i })).toHaveAttribute('tabindex', '-1')
  expect(screen.getByRole('radio', { name: /grey mode/i })).toHaveAttribute('tabindex', '-1')

  fireEvent.click(screen.getByRole('radio', { name: /dark mode/i }))

  expect(screen.getByRole('radio', { name: /dark mode/i })).toHaveAttribute('tabindex', '0')
  expect(screen.getByRole('radio', { name: /light mode/i })).toHaveAttribute('tabindex', '-1')
})

it('ArrowRight/ArrowDown move selection and focus to the next theme option, wrapping at the end', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  screen.getByRole('radio', { name: /light mode/i }).focus()

  fireEvent.keyDown(screen.getByRole('radio', { name: /light mode/i }), { key: 'ArrowRight' })
  const darkOption = screen.getByRole('radio', { name: /dark mode/i })
  expect(darkOption).toHaveAttribute('aria-checked', 'true')
  expect(darkOption).toHaveFocus()

  fireEvent.keyDown(darkOption, { key: 'ArrowDown' })
  const greyOption = screen.getByRole('radio', { name: /grey mode/i })
  expect(greyOption).toHaveAttribute('aria-checked', 'true')
  expect(greyOption).toHaveFocus()

  fireEvent.keyDown(greyOption, { key: 'ArrowRight' })
  const lightOption = screen.getByRole('radio', { name: /light mode/i })
  expect(lightOption).toHaveAttribute('aria-checked', 'true')
  expect(lightOption).toHaveFocus()
})

it('ArrowLeft/ArrowUp move selection and focus to the previous theme option, wrapping at the start', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  screen.getByRole('radio', { name: /light mode/i }).focus()

  fireEvent.keyDown(screen.getByRole('radio', { name: /light mode/i }), { key: 'ArrowLeft' })
  const greyOption = screen.getByRole('radio', { name: /grey mode/i })
  expect(greyOption).toHaveAttribute('aria-checked', 'true')
  expect(greyOption).toHaveFocus()

  fireEvent.keyDown(greyOption, { key: 'ArrowUp' })
  const darkOption = screen.getByRole('radio', { name: /dark mode/i })
  expect(darkOption).toHaveAttribute('aria-checked', 'true')
  expect(darkOption).toHaveFocus()
})

it('Home and End jump selection and focus to the first and last theme options', () => {
  renderLayout('/dashboard', {
    token: makeJwt({ sub: '1', role: 'instructor' }),
    role: 'instructor',
    user: { first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' },
  })

  fireEvent.click(screen.getByRole('button', { name: /jane doe/i }))
  screen.getByRole('radio', { name: /light mode/i }).focus()

  fireEvent.keyDown(screen.getByRole('radio', { name: /light mode/i }), { key: 'End' })
  const greyOption = screen.getByRole('radio', { name: /grey mode/i })
  expect(greyOption).toHaveAttribute('aria-checked', 'true')
  expect(greyOption).toHaveFocus()

  fireEvent.keyDown(greyOption, { key: 'Home' })
  const lightOption = screen.getByRole('radio', { name: /light mode/i })
  expect(lightOption).toHaveAttribute('aria-checked', 'true')
  expect(lightOption).toHaveFocus()
})
