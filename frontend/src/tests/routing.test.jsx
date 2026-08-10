
import React from "react"
import { render, screen } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn(() => new Promise(() => {})),
    post: vi.fn(),
  },
  setUnauthorizedHandler: vi.fn(),
  setLegalNoticeRequiredHandler: vi.fn(),
  fetchAvailableExamQuestions: vi.fn(() => new Promise(() => {})),
  fetchExamQuestions: vi.fn(() => new Promise(() => {})),
  bulkAttachExamQuestions: vi.fn(),
  updateExamQuestion: vi.fn(),
  reorderExamQuestions: vi.fn(),
  fetchExams: vi.fn(() => Promise.resolve({ data: [] })),
  fetchExamById: vi.fn(() => Promise.resolve({
    data: {
      exam_id: 5,
      exam_title: 'Midterm A',
      status: 'ready',
      exam_date: '2026-07-10',
      total_marks: 50,
      offering_id: 1,
      course_id: 1,
      course_name: 'Intro to CS',
      offering_section: '001',
      offering_term: 'Fall',
      offering_year: 2026,
      instructions: null,
      created_by_user_id: 1,
      created_at: '2026-01-01T00:00:00Z',
    },
  })),
  fetchExamConstructionConfig: vi.fn(() => Promise.resolve({
    data: {
      number_of_versions: 1,
      questions_per_exam: 10,
      shuffle_strategy: 'both',
      randomization_seed: null,
      difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
    },
  })),
  fetchExamParameterHistory: vi.fn(() => Promise.resolve({ data: [] })),
  fetchExamPresets: vi.fn(() => Promise.resolve({ data: [] })),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
  createExam: vi.fn(),
  updateExam: vi.fn(),
  duplicateExam: vi.fn(),
  fetchUpcomingExams: vi.fn(() => Promise.resolve({ data: { exams: [], timestamp: '2026-07-06T12:00:00Z' } })),
}))

vi.mock('../api/roster', () => ({
  fetchRoster: vi.fn(() => Promise.resolve([])),
  addRosterStudent: vi.fn(),
  removeRosterStudent: vi.fn(),
  importRosterCsv: vi.fn(),
}))

vi.mock('../api/exams', () => ({
  fetchExam: vi.fn(() =>
    Promise.resolve({
      exam_id: 5,
      exam_title: 'Midterm A',
      status: 'ready',
      exam_date: '2026-07-10',
    })
  ),
}))

vi.mock('../api/variants', () => ({
  fetchVariants: vi.fn(() => Promise.resolve([])),
  generateVariants: vi.fn(),
}))

import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../context/AuthContext'
import { NotificationProvider } from '../context/NotificationContext'
import { AppRoutes } from '../App'

function makeJwt(payload) {
  const enc = (obj) => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

function renderAt(path, { token, role, user, state } = {}) {
  if (token) sessionStorage.setItem('token', token)
  if (role) sessionStorage.setItem('role', role)
  if (token) {
    sessionStorage.setItem(
      'user',
      JSON.stringify(
        user ?? { legal_notice_accepted: true, legal_notice_version: '1.0' },
      ),
    )
  }
  render(
    <MemoryRouter initialEntries={[state ? { pathname: path, state } : path]}>
      <NotificationProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </NotificationProvider>
    </MemoryRouter>
  )
}

beforeEach(() => sessionStorage.clear())

// --- login route ---

it('login route renders successfully', () => {
  renderAt('/login')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

it('forgot password route renders successfully', () => {
  renderAt('/forgot-password')
  expect(screen.getByRole('button', { name: 'Send Verification Code' })).toBeInTheDocument()
})

it('activate account route renders successfully', () => {
  renderAt('/activate-account?email=instructor%40example.com')
  expect(screen.getByRole('button', { name: 'Activate Account' })).toBeInTheDocument()
})

it('legal notice route is public', () => {
  renderAt('/legal')
  expect(screen.getByRole('heading', { name: 'Legal notice' })).toBeInTheDocument()
})

// --- protected routes ---

it('instructors visiting /dashboard are redirected to the Courses Dashboard', async () => {
  // /dashboard now only serves admins — the Courses Dashboard at "/"
  // replaced the old instructor home page.
  renderAt('/dashboard', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(await screen.findByRole('heading', { name: 'Courses' })).toBeInTheDocument()
})

it('unauthenticated users are redirected to login', () => {
  renderAt('/dashboard')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

it('authenticated users who have not accepted the legal notice are gated', () => {
  renderAt('/dashboard', {
    token: makeJwt({ sub: '1', role: 'admin' }),
    role: 'admin',
    user: { legal_notice_accepted: false },
  })
  expect(screen.getByText(/Quick one-time step/i)).toBeInTheDocument()
})

it('authenticated users who already accepted skip the legal notice gate', async () => {
  renderAt('/dashboard', {
    token: makeJwt({ sub: '1', role: 'admin' }),
    role: 'admin',
    user: { legal_notice_accepted: true, legal_notice_version: '1.0' },
  })
  expect(await screen.findByRole('heading', { name: 'Administrator Overview' })).toBeInTheDocument()
  expect(screen.queryByText(/Quick one-time step/i)).not.toBeInTheDocument()
})

it('authenticated users with a stale legal notice version are gated again', () => {
  renderAt('/dashboard', {
    token: makeJwt({ sub: '1', role: 'admin' }),
    role: 'admin',
    user: { legal_notice_accepted: true, legal_notice_version: '0.9' },
  })
  expect(screen.getByText(/Quick one-time step/i)).toBeInTheDocument()
})

// --- /courses compatibility redirects ---
// The standalone Courses list/detail pages were folded into the Courses
// Dashboard at "/". Old bookmarks/links to /courses and /courses/:courseId
// should still land somewhere useful instead of falling through to the
// catch-all (which bounces unauthenticated-looking paths to /login).

it('/courses redirects authenticated instructors to the Courses Dashboard', async () => {
  renderAt('/courses', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(await screen.findByRole('heading', { name: 'Courses' })).toBeInTheDocument()
})

it('/courses/:courseId redirects authenticated instructors to the Courses Dashboard with the course selected', async () => {
  renderAt('/courses/1', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(await screen.findByRole('heading', { name: 'Courses' })).toBeInTheDocument()
})

it('unauthenticated access to /courses redirects to login', () => {
  renderAt('/courses')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

it('unauthenticated access to /courses/:courseId redirects to login', () => {
  renderAt('/courses/1')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

it('unauthenticated access to admin redirects to login', () => {
  renderAt('/admin/instructors')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

// --- admin route ---

it('admin users can access admin routes', async () => {
  // AdminDashboard is rendered at /dashboard when role === 'admin'
  renderAt('/dashboard', { token: makeJwt({ sub: '1', role: 'admin' }), role: 'admin' })
  expect(await screen.findByRole('heading', { name: 'Administrator Overview' })).toBeInTheDocument()
})

it('non-admin users are denied access to admin routes', async () => {
  // AdminRoute redirects non-admins from /admin/instructors to /dashboard,
  // which for non-admins now redirects again to the Courses Dashboard.
  renderAt('/admin/instructors', { token: makeJwt({ sub: '1', role: 'instructor' }), role: 'instructor' })
  expect(await screen.findByRole('heading', { name: 'Courses' })).toBeInTheDocument()
})

it('admin route with malformed JWT redirects to login', () => {
  renderAt('/admin/instructors', { token: 'bad.!!!.token', role: 'admin' })
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

// --- already-authenticated login redirect ---

it('authenticated instructors visiting /login are redirected to the Courses Dashboard', async () => {
  renderAt('/login', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(await screen.findByRole('heading', { name: 'Courses' })).toBeInTheDocument()
})

it('authenticated admins visiting /login are redirected to dashboard', async () => {
  renderAt('/login', { token: makeJwt({ sub: '1', role: 'admin' }), role: 'admin' })
  expect(await screen.findByRole('heading', { name: 'Administrator Overview' })).toBeInTheDocument()
})

it('unknown /banks route redirects authenticated instructors to the Courses Dashboard', async () => {
  renderAt('/banks', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(await screen.findByRole('heading', { name: 'Courses' })).toBeInTheDocument()
})

it('exam management route renders for authenticated instructors', async () => {
  renderAt('/exams', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(await screen.findByRole('heading', { name: 'Manage Exams' })).toBeInTheDocument()
})

it('unauthenticated access to exams redirects to login', () => {
  renderAt('/exams')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

it('/exams/new renders NewExamPage, not the :examId detail route', async () => {
  renderAt('/exams/new', {
    token: makeJwt({ sub: '1' }),
    role: 'instructor',
    state: { offeringId: 32, offeringLabel: 'MATH 101' },
  })
  expect(await screen.findByRole('heading', { name: 'New Exam' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Midterm A Details' })).not.toBeInTheDocument()
})

it('offering roster route renders for authenticated instructors', async () => {
  renderAt('/offerings/5/roster', {
    token: makeJwt({ sub: '1' }),
    role: 'instructor',
  })
  expect(await screen.findByRole('heading', { name: 'Student Roster' })).toBeInTheDocument()
  expect(await screen.findByText('Offering #5')).toBeInTheDocument()
})

it('unauthenticated access to offering roster redirects to login', () => {
  renderAt('/offerings/5/roster')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

it('the old exam builder route redirects to Exam Details', async () => {
  renderAt('/exams/5/build', {
    token: makeJwt({ sub: '1' }),
    role: 'instructor',
  })
  expect(await screen.findByRole('heading', { name: 'Midterm A Details' })).toBeInTheDocument()
})

it('unauthenticated access to exam builder redirects to login', () => {
  renderAt('/exams/5/build')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

it('authenticated instructors can access exam detail route', async () => {
  renderAt('/exams/5', { token: makeJwt({ sub: '1' }), role: 'instructor' })
  expect(await screen.findByRole('heading', { name: 'Midterm A Details' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
})

it('unauthenticated access to exam detail redirects to login', () => {
  renderAt('/exams/5')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

// --- wildcard ---

it('unknown routes redirect to login', () => {
  renderAt('/nonexistent')
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})
