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
import { fetchExams } from '../api/client'
import { getCoursePerformance } from '../api/analysis'

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  createCourse: vi.fn(),
  fetchCourseMembers: vi.fn(),
  addCourseMember: vi.fn(),
  removeCourseMember: vi.fn(),
}))

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => fallback),
}))

vi.mock('../api/analysis', () => ({
  getCoursePerformance: vi.fn(),
}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

// Roster/Reports are embedded via prop-driven components with their own
// dedicated test suites (OfferingRoster.test.jsx, StudentReportsPage.test.jsx)
// — here we only assert that CoursesDashboard wires them up correctly.
vi.mock('../pages/OfferingRoster', () => ({
  default: (props) =>
    React.createElement('div', {
      'data-testid': 'offering-roster-stub',
      'data-embedded': String(props.embedded),
      'data-offering-id': String(props.offeringId),
      'data-course-id': String(props.courseId),
    }),
}))

vi.mock('../pages/StudentReportsPage', () => ({
  default: (props) =>
    React.createElement('div', {
      'data-testid': 'student-reports-stub',
      'data-embedded': String(props.embedded),
      'data-offering-id': String(props.offeringId),
      'data-course-id': String(props.courseId),
    }),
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

const COURSE_1_EXAMS = [
  {
    exam_id: 501,
    course_id: 1,
    exam_title: 'Midterm 1',
    exam_date: '2026-10-10',
    status: 'draft',
    question_count: 30,
    variant_count: 2,
  },
  {
    exam_id: 502,
    course_id: 1,
    exam_title: 'Quiz 3',
    exam_date: '2026-10-24',
    status: 'finalized',
    question_count: 20,
    variant_count: 1,
  },
  {
    exam_id: 503,
    course_id: 1,
    exam_title: 'Midterm 2',
    exam_date: '2026-11-14',
    status: 'analytics_available',
    question_count: 30,
    variant_count: 2,
  },
]

const OTHER_COURSE_EXAM = {
  exam_id: 999,
  course_id: 2,
  exam_title: 'Other Course Exam',
  exam_date: '2026-09-01',
  status: 'draft',
  question_count: 10,
  variant_count: 1,
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <CoursesDashboard />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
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
  fetchExams.mockResolvedValue({ data: [...COURSE_1_EXAMS, OTHER_COURSE_EXAM] })
  getCoursePerformance.mockResolvedValue({
    course_id: 1,
    exam_count: 1,
    exams: [{ exam_id: 503, average_percentage: 73 }],
  })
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

it('shows a prompt to select a course before any course is chosen', async () => {
  renderDashboard()
  await screen.findByText('COSC111')

  const workspace = screen.getByLabelText('Course workspace')
  expect(within(workspace).getByText('Select a course to get started')).toBeInTheDocument()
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

it('renders the course exams as cards scoped to the selected course, with date, question/variant counts, status, and avg score', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')
  expect(within(workspace).getByText('Quiz 3')).toBeInTheDocument()
  expect(within(workspace).getByText('Midterm 2')).toBeInTheDocument()
  expect(within(workspace).queryByText('Other Course Exam')).not.toBeInTheDocument()

  const midterm1Card = within(workspace).getByText('Midterm 1').closest('button').parentElement
  expect(midterm1Card.textContent).toContain('Oct 10, 2026')
  expect(midterm1Card.textContent).toContain('30 questions')
  expect(midterm1Card.textContent).toContain('2 variants')
  expect(midterm1Card.textContent).toContain('Avg. Score: —')

  const quiz3Card = within(workspace).getByText('Quiz 3').closest('button').parentElement
  expect(quiz3Card.textContent).toContain('20 questions')
  expect(quiz3Card.textContent).toContain('1 variant')
  expect(quiz3Card.textContent).not.toContain('1 variants')

  const midterm2Card = within(workspace).getByText('Midterm 2').closest('button').parentElement
  expect(midterm2Card.textContent).toContain('Avg. Score: 73%')
})

it('clicking an exam card opens the existing Exam Details page', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')
  await user.click(within(workspace).getByText('Midterm 1'))

  expect(mockNavigate).toHaveBeenCalledWith('/exams/501')
})

it('pins a card marked Ongoing to the top of the exams list', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')

  const initialTitleOrder = ['Midterm 1', 'Quiz 3', 'Midterm 2']
    .map((title) => workspace.textContent.indexOf(title))
  expect(initialTitleOrder).toEqual([...initialTitleOrder].sort((a, b) => a - b))

  // Quiz 3 is the second card — mark it Ongoing.
  await user.click(within(workspace).getAllByRole('button', { name: 'Mark Ongoing' })[1])

  expect(workspace.textContent.indexOf('Quiz 3')).toBeLessThan(
    workspace.textContent.indexOf('Midterm 1')
  )
})

it('shows a Graded badge on a card marked Graded', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')

  expect(within(workspace).queryByText('Graded')).not.toBeInTheDocument()

  await user.click(within(workspace).getAllByRole('button', { name: 'Mark Graded' })[0])

  expect(within(workspace).getByText('Graded')).toBeInTheDocument()
})

it('embeds the existing Student Roster component with the selected course and its current offering', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const rosterBtn = await screen.findByRole('button', { name: 'Student Roster' })
  await waitFor(() => expect(rosterBtn).toBeEnabled())
  await user.click(rosterBtn)

  const stub = await screen.findByTestId('offering-roster-stub')
  expect(stub).toHaveAttribute('data-embedded', 'true')
  expect(stub).toHaveAttribute('data-offering-id', '10')
  expect(stub).toHaveAttribute('data-course-id', '1')
})

it('embeds the existing Student Reports & Export page with the selected course and its current offering', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const reportsBtn = await screen.findByRole('button', { name: 'Student Reports' })
  await waitFor(() => expect(reportsBtn).toBeEnabled())
  await user.click(reportsBtn)

  const stub = await screen.findByTestId('student-reports-stub')
  expect(stub).toHaveAttribute('data-embedded', 'true')
  expect(stub).toHaveAttribute('data-offering-id', '10')
  expect(stub).toHaveAttribute('data-course-id', '1')
})

it('shows the not-implemented Analytics placeholder plus only the exams with analytics available', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const analyticsBtn = await screen.findByRole('button', { name: 'Analytics' })
  await waitFor(() => expect(analyticsBtn).toBeEnabled())
  await user.click(analyticsBtn)

  const workspace = screen.getByLabelText('Course workspace')
  expect(
    await within(workspace).findByText(/Not Implemented Feature/)
  ).toBeInTheDocument()
  expect(within(workspace).getByText('Midterm 2')).toBeInTheDocument()
  expect(within(workspace).queryByText('Midterm 1')).not.toBeInTheDocument()
  expect(within(workspace).queryByText('Quiz 3')).not.toBeInTheDocument()
})
