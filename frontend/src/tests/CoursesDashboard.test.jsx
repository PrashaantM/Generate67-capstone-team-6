import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import CoursesDashboard from '../pages/CoursesDashboard'
import {
  addCourseMember,
  createCourse,
  fetchCourse,
  fetchCourseMembers,
  fetchCourseOfferings,
  fetchCourses,
  removeCourseMember,
} from '../api/courses'

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  createCourse: vi.fn(),
  fetchCourseMembers: vi.fn(),
  addCourseMember: vi.fn(),
  removeCourseMember: vi.fn(),
}))

let currentUser = { user_id: 1, email: 'owner@example.com' }
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: currentUser }),
}))

const courses = [
  {
    course_id: 1,
    created_by_user_id: 1,
    course_code: 'COSC111',
    course_name: 'Introduction to Programming',
    status: 'active',
  },
  {
    course_id: 2,
    created_by_user_id: 1,
    course_code: 'MATH200',
    course_name: 'Calculus I',
    status: 'active',
  },
  {
    course_id: 3,
    created_by_user_id: 1,
    course_code: 'COSC305',
    course_name: 'Web Development',
    status: 'archived',
  },
]

function renderDashboard() {
  return render(
    <MemoryRouter>
      <CoursesDashboard />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  currentUser = { user_id: 1, email: 'owner@example.com' }
  fetchCourses.mockResolvedValue({ data: courses })
  fetchCourseOfferings.mockResolvedValue({
    data: [{ offering_id: 10, term: 'Fall', year: 2026, status: 'active' }],
  })
  fetchCourse.mockResolvedValue({
    data: {
      course_id: 1,
      created_by_user_id: 1,
      course_code: 'COSC111',
      course_name: 'Introduction to Programming',
      status: 'active',
    },
  })
  fetchCourseMembers.mockResolvedValue({ data: [] })
})

it('lists active courses by default with ID as main text and name/offering as subtext', async () => {
  renderDashboard()

  expect(await screen.findByText('COSC111')).toBeInTheDocument()
  expect(screen.getByText('MATH200')).toBeInTheDocument()
  expect(screen.getByText('Introduction to Programming - Fall 2026')).toBeInTheDocument()
  expect(screen.queryByText('COSC305')).not.toBeInTheDocument()
})

it('switches to archived courses via the status toggle', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByRole('tab', { name: 'Archived' }))

  expect(screen.getByText('COSC305')).toBeInTheDocument()
  expect(screen.queryByText('COSC111')).not.toBeInTheDocument()
})

it('filters courses by the search box', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.type(screen.getByPlaceholderText('Search Courses'), 'math')

  expect(screen.getByText('MATH200')).toBeInTheDocument()
  expect(screen.queryByText('COSC111')).not.toBeInTheDocument()
})

it('shows an info tooltip trigger explaining course selection', async () => {
  renderDashboard()
  expect(
    await screen.findByRole('button', { name: /Select a course to view details/i })
  ).toBeInTheDocument()
})

it('disables the workspace view buttons until a course is selected', async () => {
  renderDashboard()
  await screen.findByText('COSC111')

  expect(screen.getByRole('button', { name: 'Student Roster' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Student Reports' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Analytics' })).toBeDisabled()
})

it('selecting a course shows its details, enables the view tabs, and marks the card selected', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByText('COSC111'))

  expect(await screen.findByText(/COSC111.*Introduction to Programming/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Student Roster' })).toBeEnabled()
  expect(screen.getByText('COSC111').closest('button')).toHaveAttribute('aria-current', 'true')
})

it('toggles a view tab as active when clicked', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const rosterBtn = await screen.findByRole('button', { name: 'Student Roster' })
  await waitFor(() => expect(rosterBtn).toBeEnabled())
  await user.click(rosterBtn)

  expect(rosterBtn).toHaveAttribute('aria-pressed', 'true')
})

it('renders the Section 2 workspace placeholder', async () => {
  renderDashboard()
  await screen.findByText('COSC111')
  expect(screen.getByLabelText('Course workspace')).toBeInTheDocument()
})

it('shows collaborators for the selected course and lets the owner add one', async () => {
  fetchCourseMembers.mockResolvedValue({
    data: [{ user_id: 2, first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com', role: 'co_instructor' }],
  })
  addCourseMember.mockResolvedValue({})

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  expect(await screen.findByText('Jane Doe')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: '+ Add Collaborator' }))
  await user.type(screen.getByLabelText('Collaborator email'), 'newperson@example.com')
  await user.click(screen.getByRole('button', { name: 'Add' }))

  await waitFor(() =>
    expect(addCourseMember).toHaveBeenCalledWith('1', 'newperson@example.com')
  )
})

it('lets the owner remove a co-instructor', async () => {
  fetchCourseMembers.mockResolvedValue({
    data: [{ user_id: 2, first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com', role: 'co_instructor' }],
  })
  removeCourseMember.mockResolvedValue({})

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByText('Jane Doe')

  await user.click(screen.getByRole('button', { name: 'Remove Jane Doe' }))

  await waitFor(() => expect(removeCourseMember).toHaveBeenCalledWith('1', 2))
})

it('does not let a non-owner add or remove collaborators', async () => {
  currentUser = { user_id: 999, email: 'notowner@example.com' }
  fetchCourseMembers.mockResolvedValue({
    data: [{ user_id: 2, first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com', role: 'co_instructor' }],
  })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByText('Jane Doe')

  expect(screen.queryByRole('button', { name: '+ Add Collaborator' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Remove Jane Doe' })).not.toBeInTheDocument()
})

it('collapses collaborators beyond the visible count behind read more / show less', async () => {
  const members = Array.from({ length: 7 }, (_, i) => ({
    user_id: i + 2,
    first_name: `Member${i}`,
    last_name: 'Test',
    email: `member${i}@example.com`,
    role: 'co_instructor',
  }))
  fetchCourseMembers.mockResolvedValue({ data: members })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  await screen.findByText('Member0 Test')
  expect(screen.queryByText('Member6 Test')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'read more...' }))
  expect(screen.getByText('Member6 Test')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'show less' }))
  expect(screen.queryByText('Member6 Test')).not.toBeInTheDocument()
})

it('creates a course from the sidebar and selects it', async () => {
  createCourse.mockResolvedValue({ data: { course_id: 4 } })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByRole('button', { name: '+ Create Course' }))
  await user.type(screen.getByLabelText('Course code'), 'COSC400')
  await user.type(screen.getByLabelText('Course name'), 'Advanced Topics')
  await user.click(screen.getByRole('button', { name: 'Create Course' }))

  await waitFor(() =>
    expect(createCourse).toHaveBeenCalledWith({ course_code: 'COSC400', course_name: 'Advanced Topics' })
  )
})
