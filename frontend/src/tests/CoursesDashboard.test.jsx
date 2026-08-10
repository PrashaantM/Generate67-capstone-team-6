import React from 'react'
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import CoursesDashboard from '../pages/CoursesDashboard'
import { NotificationProvider } from '../context/NotificationContext'
import NotificationViewport from '../components/common/NotificationViewport'
import {
  archiveCourse,
  archiveCourseOffering,
  createCourse,
  createCourseOffering,
  fetchCollaboratorCandidates,
  fetchCourse,
  fetchCourseMemberHistory,
  fetchCourseMembers,
  fetchCourseOfferings,
  fetchCourses,
  fetchTermTemplates,
  fetchTaAssignments,
  inviteCollaboratorsBatch,
  removeCourseMember,
  replaceTaAssignments,
  unarchiveCourse,
  unarchiveCourseOffering,
  updateCourseOffering,
  fetchNextCourseOfferingSection,
} from '../api/courses'
import { fetchExams, updateExam } from '../api/client'
import { getCoursePerformance } from '../api/analysis'

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  fetchTermTemplates: vi.fn(),
  createCourse: vi.fn(),
  archiveCourse: vi.fn(),
  unarchiveCourse: vi.fn(),
  createCourseOffering: vi.fn(),
  updateCourseOffering: vi.fn(),
  archiveCourseOffering: vi.fn(),
  unarchiveCourseOffering: vi.fn(),
  fetchCourseMembers: vi.fn(),
  fetchCourseMemberHistory: vi.fn(),
  fetchTaAssignments: vi.fn(),
  fetchCollaboratorCandidates: vi.fn(),
  inviteCollaboratorsBatch: vi.fn(),
  replaceTaAssignments: vi.fn(),
  addCourseMember: vi.fn(),
  removeCourseMember: vi.fn(),
  fetchNextCourseOfferingSection: vi.fn(),
}))

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  updateExam: vi.fn(),
  // Reached through the Exams tab's "Other Offerings" rows; the section's own
  // suite (OtherOfferingsSection.test.jsx) covers the duplicate flow itself.
  duplicateExam: vi.fn(),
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
// — here we only assert that CoursesDashboard wires them up correctly. The
// stub also exposes the onOpenReports callback via a button so the
// Roster -> Reports handoff (owned by CoursesDashboard) can be exercised.
vi.mock('../pages/OfferingRoster', () => ({
  default: (props) =>
    React.createElement(
      'div',
      {
        'data-testid': 'offering-roster-stub',
        'data-embedded': String(props.embedded),
        'data-offering-id': String(props.offeringId),
        'data-course-id': String(props.courseId),
      },
      props.onOpenReports &&
        React.createElement(
          'button',
          { type: 'button', onClick: props.onOpenReports },
          'Open Student Reports (stub)'
        )
    ),
}))

vi.mock('../pages/StudentReportsPage', () => ({
  default: (props) =>
    React.createElement(
      'div',
      {
        'data-testid': 'student-reports-stub',
        'data-embedded': String(props.embedded),
        'data-offering-id': String(props.offeringId),
        'data-course-id': String(props.courseId),
        'data-selected-student': props.selectedStudent?.name || '',
      },
      props.onContextChange &&
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              props.onContextChange({
                courseId: 2,
                offeringId: 20,
                examId: 88,
              }),
          },
          'Switch report context (stub)'
        ),
      // Same-course variant: the report filter moving between offerings of
      // the course already open is just a filter, not a context switch.
      props.onContextChange &&
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              props.onContextChange({
                courseId: 1,
                offeringId: 11,
              }),
          },
          'Switch report offering only (stub)'
        ),
      props.onOpenStudent &&
        !props.selectedStudent &&
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              props.onOpenStudent({
                studentId: 5,
                name: 'Fatima Ali',
              }),
          },
          'Open individual report (stub)'
        ),
      props.selectedStudent &&
        React.createElement(
          'span',
          null,
          `Internal report for ${props.selectedStudent.name}`
        )
    ),
}))

let currentUser = { user_id: 1, email: 'owner@example.com', role: 'instructor' }
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: currentUser, role: currentUser.role }),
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

// Every exam row from GET /exams carries its offering's identity and the
// name of whoever created it -- the Exams tab needs both to tell "this
// offering's exams" apart from the other-offering ones beneath them.
const DEFAULT_OFFERING_FIELDS = {
  offering_id: 10,
  offering_status: 'active',
  offering_section: '001',
  offering_term: 'Fall',
  offering_year: 2026,
  created_by_user_id: 1,
  created_by_first_name: 'Alex',
  created_by_last_name: 'Owner',
}

const COURSE_1_EXAMS = [
  {
    exam_id: 501,
    course_id: 1,
    exam_title: 'Midterm 1',
    exam_date: '2026-10-10',
    status: 'draft',
    question_count: 30,
    variant_count: 2,
    ...DEFAULT_OFFERING_FIELDS,
  },
  {
    exam_id: 502,
    course_id: 1,
    exam_title: 'Quiz 3',
    exam_date: '2026-10-24',
    status: 'ready',
    question_count: 20,
    variant_count: 1,
    ...DEFAULT_OFFERING_FIELDS,
  },
  {
    exam_id: 503,
    course_id: 1,
    exam_title: 'Midterm 2',
    exam_date: '2026-11-14',
    status: 'analytics_available',
    question_count: 30,
    variant_count: 2,
    ...DEFAULT_OFFERING_FIELDS,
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
  ...DEFAULT_OFFERING_FIELDS,
  offering_id: 30,
}

// Exposes the router's current search string so tests can assert on the URL
// itself (e.g. that `view=analytics` gets cleared), not just rendered UI.
function LocationProbe() {
  const location = useLocation()
  return <span data-testid="location-search">{location.search}</span>
}

function renderDashboard(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <NotificationProvider>
        <CoursesDashboard />
        <LocationProbe />
        <NotificationViewport />
      </NotificationProvider>
    </MemoryRouter>
  )
}

// The Offering picker starts with nothing selected and never auto-selects,
// so any test that needs an offering current has to open the dropdown and
// pick one. Clicking an already-selected row would toggle it off, so this is
// a no-op when the trigger already shows the target. The row is looked up
// with findByText because opening the panel before offerings resolve shows
// the "No offerings yet." hint until the request lands.
async function selectOffering(user, label) {
  const trigger = screen.getByRole('button', { name: 'Course offering' })
  if (within(trigger).queryByText(label)) return
  if (trigger.getAttribute('aria-expanded') !== 'true') {
    await user.click(trigger)
  }
  const listbox = await screen.findByRole('listbox')
  const option = await within(listbox).findByText(label)
  await user.click(option.closest('button'))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', vi.fn(() => true))
  window.localStorage.clear()
  currentUser = { user_id: 1, email: 'owner@example.com', role: 'instructor' }
  fetchCourses.mockResolvedValue({ data: courses })
  fetchCourseOfferings.mockResolvedValue({
    data: [{ offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' }],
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
  fetchCourseMemberHistory.mockResolvedValue({ data: [] })
  fetchNextCourseOfferingSection.mockResolvedValue({
    data: {
      course_id: 1,
      term: 'Winter Term 1',
      year: 2027,
      section: '002',
    },
  })
  fetchTaAssignments.mockResolvedValue({ data: [] })
  fetchCollaboratorCandidates.mockResolvedValue({
    data: [
      {
        user_id: 9,
        first_name: 'Alex',
        last_name: 'Instructor',
        email: 'newperson@example.com',
        role: 'instructor',
      },
    ],
  })
  inviteCollaboratorsBatch.mockResolvedValue({
    data: { results: [], added_count: 1, error_count: 0 },
  })
  replaceTaAssignments.mockResolvedValue({ data: [] })
  createCourseOffering.mockResolvedValue({ data: { offering_id: 99 } })
  updateCourseOffering.mockResolvedValue({ data: {} })
  archiveCourseOffering.mockResolvedValue({ data: {} })
  unarchiveCourseOffering.mockResolvedValue({ data: {} })
  archiveCourse.mockResolvedValue({ data: {} })
  unarchiveCourse.mockResolvedValue({ data: {} })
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

it('hides the Create Course button while viewing archived courses', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  expect(screen.getByRole('button', { name: 'Create Course' })).toBeInTheDocument()

  await user.click(screen.getByRole('tab', { name: 'Archived' }))
  expect(screen.queryByRole('button', { name: 'Create Course' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('tab', { name: 'Active' }))
  expect(screen.getByRole('button', { name: 'Create Course' })).toBeInTheDocument()
})

it('filters courses by the search box', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.type(screen.getByPlaceholderText('Search Courses'), 'math')

  expect(screen.getByText('MATH200')).toBeInTheDocument()
  expect(screen.queryByText('COSC111')).not.toBeInTheDocument()
})

it('hides the Analytics and Student Roster cards until a course is selected', async () => {
  renderDashboard()
  await screen.findByText('COSC111')

  expect(screen.queryByRole('button', { name: 'Student Roster' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Analytics' })).not.toBeInTheDocument()
})

it('selecting a course shows its details, the Analytics/Student Roster cards, and marks the card selected', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByText('COSC111'))

  expect(await screen.findByText(/COSC111.*Introduction to Programming/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Student Roster' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analytics' })).toBeInTheDocument()
  expect(screen.getByText('COSC111').closest('button')).toHaveAttribute('aria-current', 'true')
})

it('shows a Back to Course Details breadcrumb when a big card switches the workspace away from Exams', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const rosterBtn = await screen.findByRole('button', { name: 'Student Roster' })
  await user.click(rosterBtn)

  const backCrumb = await screen.findByRole('button', { name: 'Back to Course Details' })
  expect(backCrumb).toBeInTheDocument()
  expect(await screen.findByTestId('offering-roster-stub')).toBeInTheDocument()

  await user.click(backCrumb)
  expect(screen.queryByTestId('offering-roster-stub')).not.toBeInTheDocument()
})

it('shows a TA only the workflow tabs granted for the selected offering', async () => {
  currentUser = { user_id: 44, email: 'ta@example.com', role: 'ta' }
  fetchCourseOfferings.mockResolvedValue({
    data: [{
      offering_id: 10,
      term: 'Fall',
      year: 2026,
      section: '001',
      status: 'active',
      can_view_exams: true,
      can_view_roster: true,
      can_view_results: false,
      can_view_analytics: false,
    }],
  })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  // A TA's tabs come from the grants on whichever offering is current, and
  // nothing is current until it is picked -- so the tabs follow the pick.
  await selectOffering(user, 'Fall 2026')

  expect(await screen.findByRole('button', { name: 'Student Roster' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Question Banks' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Student Reports' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Analytics' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Create Course' })).not.toBeInTheDocument()
  expect(screen.queryByText('Collaborators')).not.toBeInTheDocument()
  expect(fetchCourseMembers).not.toHaveBeenCalled()
})

it('shows a prompt to select a course before any course is chosen', async () => {
  renderDashboard()
  await screen.findByText('COSC111')

  const workspace = screen.getByLabelText('Course workspace')
  expect(within(workspace).getByText('Select a course to get started')).toBeInTheDocument()
})

it('shows collaborators for the selected course and lets the owner add from the directory', async () => {
  fetchCourseMembers.mockResolvedValue({
    data: [{ user_id: 2, first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com', role: 'co_instructor' }],
  })
  inviteCollaboratorsBatch.mockResolvedValue({
    data: {
      results: [{
        user_id: 9,
        email: 'newperson@example.com',
        first_name: 'Alex',
        last_name: 'Instructor',
        role: 'co_instructor',
        status: 'added',
      }],
      added_count: 1,
      error_count: 0,
    },
  })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  expect(await screen.findByText('Jane Doe')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Add Collaborator' }))
  const collaboratorDialog = await screen.findByRole('dialog')
  expect(within(collaboratorDialog).getByRole('heading', { name: 'Add collaborator' })).toBeInTheDocument()
  expect(within(collaboratorDialog).queryByText(/Search instructors and teaching assistants already in the system/i)).not.toBeInTheDocument()
  expect(within(collaboratorDialog).queryByText(/Applied to teaching assistants/i)).not.toBeInTheDocument()
  expect(within(collaboratorDialog).queryByRole('heading', { name: /Invite new instructor by email/i })).not.toBeInTheDocument()
  expect(within(collaboratorDialog).queryByRole('heading', { name: /Invite new teaching assistant by email/i })).not.toBeInTheDocument()
  expect(within(collaboratorDialog).getByLabelText('Search collaborators')).toBeInTheDocument()
  expect(within(collaboratorDialog).queryByRole('group', { name: 'Resource access' })).not.toBeInTheDocument()

  await user.click(within(collaboratorDialog).getByLabelText('Search collaborators'))
  await user.click(await screen.findByRole('option', { name: /Alex Instructor/i }))
  expect(within(collaboratorDialog).queryByRole('group', { name: 'Resource access' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Confirm collaborator/i }))

  await waitFor(() =>
    expect(inviteCollaboratorsBatch).toHaveBeenCalledWith('1', expect.objectContaining({
      user_ids: [9],
    }))
  )
  expect(await screen.findByText(/Added collaborator: Alex Instructor/i)).toBeInTheDocument()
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

it('lets the owner assign granular offering access to a teaching assistant', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [{ offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' }],
  })
  fetchCourseMembers.mockResolvedValue({
    data: [{ user_id: 44, first_name: 'Taylor', last_name: 'Assistant', email: 'ta@example.com', role: 'ta' }],
  })
  fetchTaAssignments.mockResolvedValue({ data: [] })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await user.click(await screen.findByRole('button', { name: 'Taylor Assistant' }))
  const accessPanel = await screen.findByLabelText('Taylor Assistant offering access')
  expect(screen.getByRole('button', { name: 'Close resource access' })).toBeInTheDocument()
  await user.click(within(accessPanel).getByRole('checkbox', { name: 'Results' }))
  await user.click(within(accessPanel).getByRole('checkbox', { name: 'Roster' }))
  await user.click(within(accessPanel).getByRole('button', { name: 'Save access' }))

  await waitFor(() => expect(replaceTaAssignments).toHaveBeenCalledWith('1', 44, [
    expect.objectContaining({
      offering_id: 10,
      can_view_exams: false,
      can_view_roster: true,
      can_view_results: true,
      can_view_analytics: false,
    }),
  ]))
})

it('sends the grading permission, and the access it implies, when saving TA access', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [{ offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' }],
  })
  fetchCourseMembers.mockResolvedValue({
    data: [{ user_id: 44, first_name: 'Taylor', last_name: 'Assistant', email: 'ta@example.com', role: 'ta' }],
  })
  fetchTaAssignments.mockResolvedValue({ data: [] })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await user.click(await screen.findByRole('button', { name: 'Taylor Assistant' }))
  const accessPanel = await screen.findByLabelText('Taylor Assistant offering access')
  await user.click(within(accessPanel).getByRole('checkbox', { name: 'Grading (in Analysis)' }))
  await user.click(within(accessPanel).getByRole('button', { name: 'Save access' }))

  await waitFor(() => expect(replaceTaAssignments).toHaveBeenCalledWith('1', 44, [
    expect.objectContaining({
      offering_id: 10,
      can_grade: true,
      // Grading is reached through the Analysis page, so both of these have to
      // ride along or the TA is granted a right they cannot get to.
      can_view_results: true,
      can_view_analytics: true,
    }),
  ]))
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

  expect(screen.queryByRole('button', { name: 'Add Collaborator' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Remove Jane Doe' })).not.toBeInTheDocument()
})

it('loads collaborator history when History is toggled open', async () => {
  fetchCourseMembers.mockResolvedValue({
    data: [{ user_id: 2, first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com', role: 'co_instructor' }],
  })
  fetchCourseMemberHistory.mockResolvedValue({
    data: [
      {
        audit_id: 9,
        action: 'course.member.add',
        actor_email: 'owner@example.com',
        details: 'added jane@example.com',
        success: true,
        created_at: '2026-08-04T12:00:00Z',
      },
      {
        audit_id: 8,
        action: 'course.member.remove',
        actor_email: 'owner@example.com',
        details: 'removed oldta@example.com',
        success: true,
        created_at: '2026-08-03T09:00:00Z',
      },
    ],
  })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByText('Jane Doe')

  await user.click(screen.getByRole('button', { name: 'History' }))

  await waitFor(() =>
    expect(fetchCourseMemberHistory).toHaveBeenCalledWith('1', { limit: 25 })
  )
  expect(await screen.findByText(/added jane@example.com/)).toBeInTheDocument()
  expect(screen.getAllByText(/by owner@example.com/).length).toBeGreaterThanOrEqual(1)
  expect(screen.getByRole('heading', { name: 'Added' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Removed' })).toBeInTheDocument()
  expect(screen.getByText(/removed oldta@example.com/)).toBeInTheDocument()

  // Opening the Add Collaborator popover dismisses the History popover
  // (it's an outside click as far as History's popover is concerned).
  await user.click(screen.getByRole('button', { name: 'Add Collaborator' }))
  expect(screen.queryByText(/added jane@example.com/)).not.toBeInTheDocument()

  const collaboratorDialog = await screen.findByRole('dialog')
  await user.click(within(collaboratorDialog).getByLabelText('Search collaborators'))
  await user.click(await screen.findByRole('option', { name: /Alex Instructor/i }))
  inviteCollaboratorsBatch.mockResolvedValue({
    data: {
      results: [{
        user_id: 9,
        email: 'newperson@example.com',
        first_name: 'Alex',
        last_name: 'Instructor',
        role: 'co_instructor',
        status: 'added',
      }],
      added_count: 1,
      error_count: 0,
    },
  })
  fetchCourseMemberHistory.mockClear()
  fetchCourseMemberHistory.mockResolvedValue({
    data: [
      {
        audit_id: 10,
        action: 'course.member.add',
        actor_email: 'owner@example.com',
        details: 'added newperson@example.com',
        success: true,
        created_at: '2026-08-04T12:05:00Z',
      },
    ],
  })
  await user.click(screen.getByRole('button', { name: /Confirm collaborator/i }))

  await waitFor(() => expect(inviteCollaboratorsBatch).toHaveBeenCalled())

  // Re-opening History picks up the refreshed member list.
  await user.click(screen.getByRole('button', { name: 'History' }))
  await waitFor(() =>
    expect(fetchCourseMemberHistory).toHaveBeenCalledWith('1', { limit: 25 })
  )
  expect(await screen.findByText(/added newperson@example.com/)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Added' })).toBeInTheDocument()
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

  await user.click(screen.getByRole('button', { name: '+2 more' }))
  expect(screen.getByText('Member6 Test')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'show less' }))
  expect(screen.queryByText('Member6 Test')).not.toBeInTheDocument()
})

it('creates a course from the sidebar and selects it', async () => {
  createCourse.mockResolvedValue({ data: { course_id: 4 } })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByRole('button', { name: 'Create Course' }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('AAA(A) 000')).toBeInTheDocument()
  const courseCode = within(dialog).getByLabelText('Course code')
  await user.type(courseCode, 'cosc400')
  expect(courseCode).toHaveValue('cosc400')
  await user.type(within(dialog).getByLabelText('Course name'), 'Advanced Topics')
  await user.click(within(dialog).getByRole('button', { name: 'Create Course' }))

  await waitFor(() =>
    expect(createCourse).toHaveBeenCalledWith({ course_code: 'COSC400', course_name: 'Advanced Topics' })
  )
})

it('does not rewrite the course code while typing, even mid-edit', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByRole('button', { name: 'Create Course' }))
  const dialog = screen.getByRole('dialog')
  const courseCode = within(dialog).getByLabelText('Course code')

  await user.type(courseCode, 'ENGL 101')
  expect(courseCode).toHaveValue('ENGL 101')

  // Deleting the "G" must leave "101" untouched — no reformatting on edit.
  await user.click(courseCode)
  courseCode.setSelectionRange(2, 3)
  await user.keyboard('{Backspace}')
  expect(courseCode).toHaveValue('ENL 101')
})

it.each([
  ['', 'Course code is required.'],
  ['EN 101', 'Course code must contain 3 or 4 letters followed by a 3-digit course number (e.g., COSC 101 or MATH 200).'],
  ['ENGLX101', 'Course code must contain 3 or 4 letters followed by a 3-digit course number (e.g., COSC 101 or MATH 200).'],
  ['ENGL', 'Enter a course number after the 3- or 4-letter subject code (e.g., COSC 101).'],
  ['ENGL ABC', 'Enter a valid course number (e.g., COSC 101).'],
  ['ENGL 1', 'Enter a complete course code (e.g., COSC 101).'],
])('rejects course code %j on submit with a specific message', async (input, message) => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByRole('button', { name: 'Create Course' }))
  const dialog = screen.getByRole('dialog')
  const courseCode = within(dialog).getByLabelText('Course code')

  if (input) await user.type(courseCode, input)
  await user.type(within(dialog).getByLabelText('Course name'), 'Advanced Topics')
  await user.click(within(dialog).getByRole('button', { name: 'Create Course' }))

  expect(await within(dialog).findByRole('alert')).toHaveTextContent(message)
  expect(createCourse).not.toHaveBeenCalled()
})

it('accepts a course code with or without a space as equivalent, normalized only on submit', async () => {
  createCourse.mockResolvedValue({ data: { course_id: 4 } })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByRole('button', { name: 'Create Course' }))
  const dialog = screen.getByRole('dialog')
  const courseCode = within(dialog).getByLabelText('Course code')

  await user.type(courseCode, 'engl101')
  expect(courseCode).toHaveValue('engl101')
  await user.type(within(dialog).getByLabelText('Course name'), 'English I')
  await user.click(within(dialog).getByRole('button', { name: 'Create Course' }))

  await waitFor(() =>
    expect(createCourse).toHaveBeenCalledWith({ course_code: 'ENGL101', course_name: 'English I' })
  )
})

it('accepts a 3-letter subject code and normalizes it on submit', async () => {
  createCourse.mockResolvedValue({ data: { course_id: 5 } })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')

  await user.click(screen.getByRole('button', { name: 'Create Course' }))
  const dialog = screen.getByRole('dialog')
  await user.type(within(dialog).getByLabelText('Course code'), 'bio 110')
  await user.type(within(dialog).getByLabelText('Course name'), 'Biology I')
  await user.click(within(dialog).getByRole('button', { name: 'Create Course' }))

  await waitFor(() =>
    expect(createCourse).toHaveBeenCalledWith({ course_code: 'BIO110', course_name: 'Biology I' })
  )
})

it('opens the Create Course modal when arriving with an openCreate nav-state intent', async () => {
  renderDashboard([{ pathname: '/', state: { openCreate: true } }])
  await screen.findByText('COSC111')

  expect(screen.getByRole('heading', { name: 'Create Course' })).toBeInTheDocument()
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

function todayStr () {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

it('pins a ready exam dated today (Ongoing) to the top of the exams list and persists the pin', async () => {
  fetchExams.mockResolvedValue({
    data: [
      COURSE_1_EXAMS[0],
      { ...COURSE_1_EXAMS[1], exam_date: todayStr() },
      COURSE_1_EXAMS[2],
      OTHER_COURSE_EXAM,
    ],
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')

  const quizCard = screen.getByText('Quiz 3').closest('div[class^="_card_"]')
  expect(within(quizCard).getByText('Ongoing')).toBeInTheDocument()
  expect(workspace.textContent.indexOf('Quiz 3')).toBeLessThan(
    workspace.textContent.indexOf('Midterm 1')
  )

  await waitFor(() => {
    const stored = JSON.parse(window.localStorage.getItem('courseDashboard.examPinned'))
    expect(stored['502']).toBe(true)
  })
})

it('shows a Graded badge automatically once an exam has analytics available', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')

  // Midterm 2 is seeded with status analytics_available -- Graded is
  // derived from that status directly, no instructor action needed.
  const midterm2Card = screen.getByText('Midterm 2').closest('div[class^="_card_"]')
  expect(within(midterm2Card).getByText('Graded')).toBeInTheDocument()
})

it('reorders exam cards via drag-and-drop and persists the order in localStorage', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')

  const initialOrder = ['Midterm 1', 'Quiz 3', 'Midterm 2']
    .map((title) => workspace.textContent.indexOf(title))
  expect(initialOrder).toEqual([...initialOrder].sort((a, b) => a - b))

  const handles = within(workspace).getAllByLabelText('Drag to reorder')
  expect(handles).toHaveLength(3)

  const midterm1Card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
  fireEvent.dragStart(handles[0])
  fireEvent.dragOver(screen.getByText('Quiz 3').closest('div[class^="_card_"]'))
  fireEvent.drop(screen.getByText('Quiz 3').closest('div[class^="_card_"]'))

  expect(workspace.textContent.indexOf('Quiz 3')).toBeLessThan(
    workspace.textContent.indexOf('Midterm 1')
  )
  expect(midterm1Card).toBeInTheDocument()

  const stored = JSON.parse(window.localStorage.getItem('courseDashboard.examOrder'))
  expect(stored['1']).toEqual([502, 501, 503])
})

it('embeds the existing Student Roster component with the selected course and its current offering', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const rosterBtn = await screen.findByRole('button', { name: 'Student Roster' })
  await user.click(rosterBtn)

  const stub = await screen.findByTestId('offering-roster-stub')
  expect(stub).toHaveAttribute('data-embedded', 'true')
  expect(stub).toHaveAttribute('data-offering-id', '10')
  expect(stub).toHaveAttribute('data-course-id', '1')
  expect(
    within(screen.getByLabelText('Course workspace')).getByRole('heading', { name: 'Student Roster' })
  ).toBeInTheDocument()
})

it('embeds the existing Student Reports & Export page when Student Reports is opened from the Roster stub, with Back to Roster / Back to Course Details breadcrumbs', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const rosterBtn = await screen.findByRole('button', { name: 'Student Roster' })
  await user.click(rosterBtn)
  await screen.findByTestId('offering-roster-stub')

  await user.click(screen.getByRole('button', { name: 'Open Student Reports (stub)' }))

  const stub = await screen.findByTestId('student-reports-stub')
  expect(stub).toHaveAttribute('data-embedded', 'true')
  expect(stub).toHaveAttribute('data-offering-id', '10')
  expect(stub).toHaveAttribute('data-course-id', '1')
  expect(screen.getByRole('button', { name: 'Back to Course Details' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Back to Roster' })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Back to Roster' }))
  expect(await screen.findByTestId('offering-roster-stub')).toBeInTheDocument()
})

it('keeps an individual report inside Courses and returns through the Student Reports breadcrumb', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')
  await user.click(await screen.findByRole('button', { name: 'Student Roster' }))
  await screen.findByTestId('offering-roster-stub')
  await user.click(screen.getByRole('button', { name: 'Open Student Reports (stub)' }))

  await user.click(
    await screen.findByRole('button', {
      name: 'Open individual report (stub)',
    })
  )

  const stub = screen.getByTestId('student-reports-stub')
  expect(stub).toHaveAttribute('data-selected-student', 'Fatima Ali')
  expect(screen.getByText('Internal report for Fatima Ali')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Student Reports' })).toBeInTheDocument()
  expect(
    screen.getByText('Fatima Ali', { selector: '[aria-current="page"]' })
  ).toBeInTheDocument()
  expect(
    screen.getByRole('complementary', { name: 'Courses' })
  ).toBeInTheDocument()
  expect(screen.getByText(/COSC111.*Introduction to Programming/)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Student Reports' }))

  expect(stub).toHaveAttribute('data-selected-student', '')
  expect(screen.queryByText('Internal report for Fatima Ali')).not.toBeInTheDocument()
  expect(screen.getByTestId('student-reports-stub')).toBeInTheDocument()
})

// Regression: the report tab's own course/year/offering filter used to write
// straight to selectedOfferingId, silently relocating the sidebar selector --
// and with it the Roster and Create Exam context -- out from under the user.
it('moves only the report view when the report filter picks another offering of the same course', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [
      { offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' },
      { offering_id: 11, term: 'Winter Term 1', year: 2027, section: '002', status: 'active' },
    ],
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const trigger = screen.getByRole('button', { name: 'Course offering' })
  expect(within(trigger).getByText('Fall 2026')).toBeInTheDocument()

  await user.click(await screen.findByRole('button', { name: 'Student Roster' }))
  await screen.findByTestId('offering-roster-stub')
  await user.click(screen.getByRole('button', { name: 'Open Student Reports (stub)' }))
  const stub = await screen.findByTestId('student-reports-stub')
  expect(stub).toHaveAttribute('data-offering-id', '10')

  await user.click(screen.getByRole('button', { name: 'Switch report offering only (stub)' }))

  // The report view follows the filter...
  await waitFor(() => {
    expect(screen.getByTestId('student-reports-stub')).toHaveAttribute('data-offering-id', '11')
  })
  // ...while the sidebar selector stays exactly where the user left it.
  expect(within(trigger).getByText('Fall 2026')).toBeInTheDocument()

  // And so does the Roster, which reads the same main selection.
  await user.click(screen.getByRole('button', { name: 'Student Roster' }))
  expect(await screen.findByTestId('offering-roster-stub')).toHaveAttribute('data-offering-id', '10')
})

it('drops the report offering when the course changes so it cannot leak into the new course', async () => {
  const user = userEvent.setup()
  fetchCourseOfferings.mockImplementation((courseId) =>
    Promise.resolve({
      data:
        String(courseId) === '1'
          ? [
              { offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' },
              { offering_id: 11, term: 'Winter Term 1', year: 2027, section: '002', status: 'active' },
            ]
          : [{ offering_id: 20, term: 'Fall', year: 2026, section: '001', status: 'active' }],
    })
  )
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  await user.click(await screen.findByRole('button', { name: 'Student Roster' }))
  await screen.findByTestId('offering-roster-stub')
  await user.click(screen.getByRole('button', { name: 'Open Student Reports (stub)' }))
  await screen.findByTestId('student-reports-stub')
  await user.click(screen.getByRole('button', { name: 'Switch report offering only (stub)' }))
  await waitFor(() => {
    expect(screen.getByTestId('student-reports-stub')).toHaveAttribute('data-offering-id', '11')
  })

  // Course 1's report offering (11) must not survive into course 2, whose
  // offerings it doesn't even belong to.
  await user.click(screen.getByRole('button', { name: 'Switch report context (stub)' }))

  await waitFor(() => {
    expect(screen.getByTestId('student-reports-stub')).toHaveAttribute('data-offering-id', '20')
  })
})

it('splits the Exams tab into this offering\'s exams and an Other Offerings section', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [
      { offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' },
      { offering_id: 11, term: 'Winter Term 1', year: 2027, section: '002', status: 'active' },
    ],
  })
  fetchExams.mockResolvedValue({
    data: [
      COURSE_1_EXAMS[0],
      // A sibling section of the same course, taught by someone else.
      {
        ...COURSE_1_EXAMS[1],
        offering_id: 11,
        offering_section: '002',
        offering_term: 'Winter Term 1',
        offering_year: 2027,
        created_by_first_name: 'Jordan',
        created_by_last_name: 'Lee',
      },
      // A past term of the same course.
      {
        ...COURSE_1_EXAMS[2],
        offering_id: 12,
        offering_status: 'archived',
        offering_section: '001',
        offering_term: 'Fall',
        offering_year: 2024,
      },
      OTHER_COURSE_EXAM,
    ],
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')

  // The selected offering's exam stays a full card; the other two drop into
  // the compact section beneath it, under their respective headings.
  expect(screen.getByText('Midterm 1').closest('div[class^="_card_"]')).toBeInTheDocument()
  expect(screen.getByText('Quiz 3').closest('div[class^="_card_"]')).toBeNull()

  expect(screen.getByText('Other Offerings')).toBeInTheDocument()
  expect(screen.getByText('Other Sections')).toBeInTheDocument()
  expect(screen.getByText('Section 002')).toBeInTheDocument()
  expect(screen.getByText('Jordan Lee')).toBeInTheDocument()
  expect(screen.getByText('Archived Offerings')).toBeInTheDocument()
  expect(screen.getByText('Fall 2024 · Section 001')).toBeInTheDocument()

  // Another course's exams are still filtered out entirely.
  expect(screen.queryByText('Other Course Exam')).not.toBeInTheDocument()
})

it('still shows the Other Offerings section, with an empty message, when every exam belongs to the selected offering', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')

  expect(screen.getByText('Other Offerings')).toBeInTheDocument()
  expect(
    screen.getByText('Exams from archived offerings or other sections will show up here.')
  ).toBeInTheDocument()
})

it('never shows a TA the Other Offerings section, even when the course has exams in other offerings', async () => {
  currentUser = { user_id: 44, email: 'ta@example.com', role: 'ta' }
  fetchCourseOfferings.mockResolvedValue({
    data: [{
      offering_id: 10,
      term: 'Fall',
      year: 2026,
      section: '001',
      status: 'active',
      can_view_exams: true,
      can_view_roster: false,
      can_view_results: false,
      can_view_analytics: false,
    }],
  })
  fetchExams.mockResolvedValue({
    data: [
      COURSE_1_EXAMS[0],
      {
        ...COURSE_1_EXAMS[1],
        offering_id: 12,
        offering_status: 'archived',
        offering_section: '001',
        offering_term: 'Fall',
        offering_year: 2024,
      },
    ],
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Midterm 1')

  // A TA's grants are per offering, so exams from offerings they were never
  // assigned to must not leak in through the secondary section.
  expect(screen.queryByText('Other Offerings')).not.toBeInTheDocument()
  expect(screen.queryByText('Archived Offerings')).not.toBeInTheDocument()
  expect(screen.queryByText('Quiz 3')).not.toBeInTheDocument()
})

it('keeps Student Reports on the explicitly requested archived offering when report filters switch course context', async () => {
  const user = userEvent.setup()

  fetchCourseOfferings.mockImplementation((courseId) =>
    Promise.resolve({
      data:
        String(courseId) === '2'
          ? [
              {
                offering_id: 20,
                term: 'Winter Term 1',
                year: 2026,
                section: '001',
                status: 'archived',
              },
              {
                offering_id: 21,
                term: 'Winter Term 2',
                year: 2026,
                section: '001',
                status: 'active',
              },
            ]
          : [
              {
                offering_id: 10,
                term: 'Fall',
                year: 2026,
                section: '001',
                status: 'active',
              },
            ],
    })
  )
  fetchCourse.mockImplementation((courseId) =>
    Promise.resolve({
      data:
        String(courseId) === '2'
          ? {
              course_id: 2,
              created_by_user_id: 1,
              course_code: 'MATH200',
              course_name: 'Calculus I',
              status: 'active',
            }
          : {
              course_id: 1,
              created_by_user_id: 1,
              course_code: 'COSC111',
              course_name: 'Introduction to Programming',
              status: 'active',
            },
    })
  )

  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')
  await user.click(await screen.findByRole('button', { name: 'Student Roster' }))
  await screen.findByTestId('offering-roster-stub')
  await user.click(screen.getByRole('button', { name: 'Open Student Reports (stub)' }))

  await user.click(
    await screen.findByRole('button', {
      name: 'Switch report context (stub)',
    })
  )

  await waitFor(() => {
    const report = screen.getByTestId('student-reports-stub')
    expect(report).toHaveAttribute('data-course-id', '2')
    expect(report).toHaveAttribute('data-offering-id', '20')
  })

  expect(screen.getByText('MATH200').closest('button')).toHaveAttribute(
    'aria-current',
    'true'
  )
  expect(screen.getByTestId('student-reports-stub')).toBeInTheDocument()
})

it('shows only exams with analytics available and opens their analysis directly', async () => {
  const user = userEvent.setup()

  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const analyticsBtn = await screen.findByRole('button', { name: 'Analytics' })
  await user.click(analyticsBtn)

  const workspace = screen.getByLabelText('Course workspace')

  expect(
    await within(workspace).findByRole('heading', { name: 'Analytics' })
  ).toBeInTheDocument()

  expect(within(workspace).getByText('Midterm 2')).toBeInTheDocument()
  expect(within(workspace).queryByText('Midterm 1')).not.toBeInTheDocument()
  expect(within(workspace).queryByText('Quiz 3')).not.toBeInTheDocument()

  await user.click(
    within(workspace).getByText('Midterm 2').closest('button')
  )

  expect(mockNavigate).toHaveBeenCalledWith('/exams/503/analysis')
})

it('opens the Analytics workspace from the course analytics URL', async () => {
  renderDashboard(['/?course=1&view=analytics'])

  const workspace = screen.getByLabelText('Course workspace')

  expect(
    await within(workspace).findByRole('heading', { name: 'Analytics' })
  ).toBeInTheDocument()

  expect(within(workspace).getByText('Midterm 2')).toBeInTheDocument()
  expect(within(workspace).queryByText('Midterm 1')).not.toBeInTheDocument()
  expect(within(workspace).queryByText('Quiz 3')).not.toBeInTheDocument()

  expect(
    within(workspace).getByRole('button', {
      name: 'Back to Course Details',
    })
  ).toBeInTheDocument()
})

it('clears the analytics view param when leaving Analytics for another workspace, so it cannot resurface on a later course refetch', async () => {
  const user = userEvent.setup()

  renderDashboard(['/?course=1&view=analytics'])

  const workspace = screen.getByLabelText('Course workspace')
  expect(
    await within(workspace).findByRole('heading', { name: 'Analytics' })
  ).toBeInTheDocument()

  // A deep link into Analytics keeps `view=analytics` in the URL as long as
  // the workspace stays on Analytics.
  expect(screen.getByTestId('location-search').textContent).toBe(
    '?course=1&view=analytics'
  )

  await selectOffering(user, 'Fall 2026')
  const rosterBtn = await screen.findByRole('button', { name: 'Student Roster' })
  await user.click(rosterBtn)

  expect(await screen.findByTestId('offering-roster-stub')).toBeInTheDocument()

  // `view=analytics` must be cleared once the workspace leaves Analytics --
  // otherwise a re-run of the course-load effect (e.g. on refresh) reads it
  // back and snaps the workspace back into Analytics.
  await waitFor(() =>
    expect(screen.getByTestId('location-search').textContent).toBe('?course=1')
  )
})

it('creates a course offering from the offering row and selects it', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByRole('button', { name: 'New Offering' })

  await user.click(screen.getByRole('button', { name: 'New Offering' }))

  const modal = screen
    .getByRole('heading', {
      name: 'Create Course Offering',
    })
    .closest('div')

  await user.selectOptions(
    within(modal).getByRole('combobox', {
      name: /^Term$/i,
    }),
    'Winter Term 1'
  )

  await user.type(
    within(modal).getByRole('spinbutton', {
      name: /year/i,
    }),
    '2027'
  )

  await waitFor(() =>
    expect(fetchNextCourseOfferingSection).toHaveBeenCalledWith(
      '1',
      'Winter Term 1',
      2027
    )
  )

  const sectionInput = within(modal).getByRole(
    'textbox',
    { name: /section/i }
  )

  await waitFor(() =>
    expect(sectionInput).toHaveValue('002')
  )

  expect(sectionInput).toHaveAttribute('readonly')

  await user.click(
    within(modal).getByRole('button', {
      name: /create offering/i,
    })
  )

  await waitFor(() =>
    expect(createCourseOffering).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({
        term: 'Winter Term 1',
        year: 2027,
      })
    )
  )

  const submittedPayload =
    createCourseOffering.mock.calls[0][1]

  expect(submittedPayload).not.toHaveProperty('section')

  expect(
    screen.queryByRole('heading', {
      name: 'Create Course Offering',
    })
  ).not.toBeInTheDocument()
})

it('offers a New Offering action from the Student Roster empty state when the course has no offerings', async () => {
  fetchCourseOfferings.mockResolvedValue({ data: [] })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const rosterBtn = await screen.findByRole('button', { name: 'Student Roster' })
  await user.click(rosterBtn)

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('No offerings yet')

  await user.click(within(workspace).getByRole('button', { name: 'New Offering' }))
  expect(screen.getByRole('heading', { name: 'Create Course Offering' })).toBeInTheDocument()
})

it('never auto-selects an offering, and lets the user pick one from the dropdown', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [
      { offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' },
      { offering_id: 11, term: 'Winter Term 1', year: 2027, section: '002', status: 'active' },
    ],
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const trigger = await screen.findByRole('button', { name: 'Course offering' })
  await user.click(trigger)
  const listbox = await screen.findByRole('listbox')
  // Waiting for the row proves the offerings resolved, so the placeholder on
  // the trigger is the settled state and not the pre-load one: Winter Term 1
  // 2027 is the most recent active offering and still nothing is picked.
  await within(listbox).findByText('Winter Term 1 2027')
  expect(within(trigger).getByText('Select a Course Offering')).toBeInTheDocument()

  await user.click(within(listbox).getByText('Winter Term 1 2027').closest('button'))
  expect(within(trigger).getByText('Winter Term 1 2027')).toBeInTheDocument()

  const rosterBtn = screen.getByRole('button', { name: 'Student Roster' })
  await user.click(rosterBtn)

  const stub = await screen.findByTestId('offering-roster-stub')
  expect(stub).toHaveAttribute('data-offering-id', '11')

  // Switching offerings from the dropdown updates the trigger and re-scopes
  // the already-open Roster view to the newly picked offering.
  await selectOffering(user, 'Fall 2026')

  expect(within(trigger).getByText('Fall 2026')).toBeInTheDocument()
  expect(await screen.findByTestId('offering-roster-stub')).toHaveAttribute('data-offering-id', '10')
})

it('keeps the offering dropdown open after picking so the user can keep managing offerings, and lets them deselect by clicking the selected row again', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [
      { offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' },
      { offering_id: 11, term: 'Winter Term 1', year: 2027, section: '002', status: 'active' },
    ],
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const trigger = await screen.findByRole('button', { name: 'Course offering' })
  await user.click(trigger)
  await user.click((await screen.findByText('Fall 2026')).closest('button'))

  // The panel is still open -- both offerings remain visible instead of
  // the dropdown snapping shut after the pick.
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText('Winter Term 1 2027')).toBeInTheDocument()
  expect(within(trigger).getByText('Fall 2026')).toBeInTheDocument()

  // Clicking the already-selected row again deselects it.
  const listbox = screen.getByRole('listbox')
  await user.click(within(listbox).getByText('Fall 2026').closest('button'))
  expect(within(trigger).getByText('Select a Course Offering')).toBeInTheDocument()
})

it('mentions the offering\'s year range on its card, derived from start/end date', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [
      {
        offering_id: 10,
        term: 'Winter Term 1',
        year: 2026,
        section: '001',
        status: 'active',
        start_date: '2026-09-05',
        end_date: '2027-04-20',
      },
    ],
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  await selectOffering(user, 'Winter Term 1 2026')

  const trigger = screen.getByRole('button', { name: 'Course offering' })
  await within(trigger).findByText(/2026-2027/)

  // The panel stays open after a pick, so the row is still on screen and
  // carries the same range as the trigger.
  const listbox = screen.getByRole('listbox')
  const option = within(listbox).getByText('Winter Term 1 2026').closest('button')
  expect(within(option).getByText(/2026-2027/)).toBeInTheDocument()
})

it('edits the selected offering via the offering actions menu', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  // Once Fall 2026 is picked its actions menu is reachable on the closed
  // trigger, without reopening the dropdown.
  await selectOffering(user, 'Fall 2026')
  await user.click(screen.getByRole('button', { name: 'Course offering' }))

  await user.click(await screen.findByRole('button', { name: 'Fall 2026 offering actions' }))
  await user.click(screen.getByRole('menuitem', { name: 'Edit Offering' }))

  expect(screen.getByRole('heading', { name: 'Edit Course Offering' })).toBeInTheDocument()
})

it('archives the selected offering via the offering actions menu', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  await selectOffering(user, 'Fall 2026')
  await user.click(screen.getByRole('button', { name: 'Course offering' }))

  await user.click(await screen.findByRole('button', { name: 'Fall 2026 offering actions' }))
  await user.click(screen.getByRole('menuitem', { name: 'Archive Offering' }))

  await waitFor(() => expect(archiveCourseOffering).toHaveBeenCalledWith('1', 10))
})

it('clears the offering selection when the selected offering is archived, without sliding over to a sibling', async () => {
  // A stateful fake backend: fetchCourseOfferings always reflects the
  // current state of `offeringsData`, and archiveCourseOffering mutates it
  // -- this way every caller of fetchCourseOfferings (both the per-course
  // sidebar label lookups and the details-panel loadOfferings) sees the
  // same up-to-date list, regardless of call order/count.
  const offeringsData = [
    { offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' },
    { offering_id: 11, term: 'Winter Term 1', year: 2027, section: '002', status: 'active' },
  ]
  fetchCourseOfferings.mockImplementation(() => Promise.resolve({ data: [...offeringsData] }))
  archiveCourseOffering.mockImplementation((_courseId, offeringId) => {
    const offering = offeringsData.find((item) => item.offering_id === offeringId)
    if (offering) offering.status = 'archived'
    return Promise.resolve({ data: {} })
  })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  await selectOffering(user, 'Winter Term 1 2027')
  const trigger = screen.getByRole('button', { name: 'Course offering' })
  await user.click(trigger)

  // The selected offering's own actions menu (the three dots on the closed
  // trigger) is reachable without reopening the offering dropdown.
  await user.click(screen.getByRole('button', { name: 'Winter Term 1 2027 offering actions' }))
  await user.click(screen.getByRole('menuitem', { name: 'Archive Offering' }))
  await waitFor(() => expect(archiveCourseOffering).toHaveBeenCalledWith('1', 11))

  // Fall 2026 is still active and would be the obvious substitute, but the
  // picker empties out instead of moving the workspace somewhere the user
  // never asked for.
  await waitFor(() => {
    expect(within(trigger).getByText('Select a Course Offering')).toBeInTheDocument()
  })

  const workspace = screen.getByLabelText('Course workspace')
  await waitFor(() =>
    expect(within(workspace).queryByRole('button', { name: 'Create Exam' })).not.toBeInTheDocument()
  )
  expect(
    within(workspace).getByText('Select a course offering above to add exams.')
  ).toBeInTheDocument()

  // Picking the survivor by hand brings the offering-scoped actions back,
  // now pointed at it.
  await selectOffering(user, 'Fall 2026')
  await user.click(trigger)
  await user.click(await within(workspace).findByRole('button', { name: 'Create Exam' }))
  expect(mockNavigate).toHaveBeenCalledWith(
    '/exams/new',
    expect.objectContaining({ state: expect.objectContaining({ offeringId: 10 }) })
  )
})

it('clears the offering selection when the only active offering is archived, and offering-scoped actions stop', async () => {
  const offeringsData = [
    { offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' },
  ]
  fetchCourseOfferings.mockImplementation(() => Promise.resolve({ data: [...offeringsData] }))
  archiveCourseOffering.mockImplementation((_courseId, offeringId) => {
    const offering = offeringsData.find((item) => item.offering_id === offeringId)
    if (offering) offering.status = 'archived'
    return Promise.resolve({ data: {} })
  })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByRole('button', { name: 'Create Exam' })

  await user.click(screen.getByRole('button', { name: 'Fall 2026 offering actions' }))
  await user.click(screen.getByRole('menuitem', { name: 'Archive Offering' }))
  await waitFor(() => expect(archiveCourseOffering).toHaveBeenCalledWith('1', 10))

  await waitFor(() =>
    expect(within(workspace).queryByRole('button', { name: 'Create Exam' })).not.toBeInTheDocument()
  )
  expect(within(workspace).getByText('Create a course offering first to add exams.')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Student Roster' }))
  await within(workspace).findByText('No offerings yet')
})

it('lists archived offerings in a compact dropdown next to New Offering, and unarchives from it', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [
      { offering_id: 10, term: 'Fall', year: 2026, section: '001', status: 'active' },
      { offering_id: 11, term: 'Winter Term 1', year: 2025, section: '002', status: 'archived' },
    ],
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByRole('button', { name: 'Archived (1)' })

  // The archived offering isn't rendered as its own card, nor as an option
  // in the main offering dropdown.
  expect(screen.queryByText('Winter Term 1 2025')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Archived (1)' }))
  expect(screen.getByText(/Winter Term 1 2025.*Section 002/)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Unarchive' }))
  await waitFor(() => expect(unarchiveCourseOffering).toHaveBeenCalledWith('1', 11))
})

it('opens the collaborator History popover sized to fit the Course Details panel, and resizes it by dragging an edge', async () => {
  const user = userEvent.setup()
  const detailsPanelRect = { left: 0, right: 500, top: 0, bottom: 400, width: 500, height: 400, x: 0, y: 0, toJSON() {} }
  const anchorRect = { left: 200, right: 240, top: 40, bottom: 70, width: 40, height: 30, x: 200, y: 40, toJSON() {} }
  const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return typeof this.className === 'string' && this.className.includes('detailsPanel')
      ? detailsPanelRect
      : anchorRect
  })

  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByRole('button', { name: 'Course offering' })

  await user.click(screen.getByRole('button', { name: 'History' }))
  const historyDialog = await screen.findByRole('dialog')

  // Default width is clamped to the Course Details panel's right edge
  // (panel right 500, anchor left 200, minus margin = 290) rather than the
  // full 420 default, since the anchor sits close to that edge here.
  expect(historyDialog.style.width).toBe('290px')

  const eastHandle = historyDialog.querySelector('[class*="historyResizeE"]')
  fireEvent.mouseDown(eastHandle, { clientX: 240, clientY: 55 })

  // Dragging further right than the panel allows stays clamped at the
  // border, and the cursor falls back to the plain arrow to signal that.
  fireEvent.mouseMove(window, { clientX: 800, clientY: 55 })
  expect(historyDialog.style.width).toBe('290px')
  expect(document.body.style.cursor).toBe('default')

  fireEvent.mouseUp(window)
  expect(document.body.style.cursor).toBe('')

  rectSpy.mockRestore()
})

it('shrinks the collaborator History popover by dragging its west edge, without exceeding the Course Details panel on the right', async () => {
  const user = userEvent.setup()
  const detailsPanelRect = { left: 0, right: 500, top: 0, bottom: 400, width: 500, height: 400, x: 0, y: 0, toJSON() {} }
  const anchorRect = { left: 200, right: 240, top: 40, bottom: 70, width: 40, height: 30, x: 200, y: 40, toJSON() {} }
  const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return typeof this.className === 'string' && this.className.includes('detailsPanel')
      ? detailsPanelRect
      : anchorRect
  })

  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByRole('button', { name: 'Course offering' })

  await user.click(screen.getByRole('button', { name: 'History' }))
  const historyDialog = await screen.findByRole('dialog')
  expect(historyDialog.style.width).toBe('290px')

  const westHandle = historyDialog.querySelector('[class*="historyResizeW"]')
  fireEvent.mouseDown(westHandle, { clientX: 200, clientY: 55 })
  // Dragging the west edge right by 20px shrinks the box by 20px and shifts
  // its left edge right by the same amount (not left, which would grow it).
  fireEvent.mouseMove(window, { clientX: 220, clientY: 55 })
  expect(historyDialog.style.width).toBe('270px')
  expect(historyDialog.style.transform).toBe('translate(20px, 0px)')

  fireEvent.mouseUp(window)
  rectSpy.mockRestore()
})

it('shifts the History popover left instead of overflowing the panel when the anchor has less than the minimum width available to its right', async () => {
  const user = userEvent.setup()
  const detailsPanelRect = { left: 0, right: 500, top: 0, bottom: 400, width: 500, height: 400, x: 0, y: 0, toJSON() {} }
  // Only 90px available to the anchor's right (500 - 400 - 10 margin),
  // well under the 260px minimum popover width.
  const anchorRect = { left: 400, right: 440, top: 40, bottom: 70, width: 40, height: 30, x: 400, y: 40, toJSON() {} }
  const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return typeof this.className === 'string' && this.className.includes('detailsPanel')
      ? detailsPanelRect
      : anchorRect
  })

  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByRole('button', { name: 'Course offering' })

  await user.click(screen.getByRole('button', { name: 'History' }))
  const historyDialog = await screen.findByRole('dialog')

  // Width stays at the 260px minimum, but the popover is shifted left by
  // the overflow amount so its right edge lands exactly on the panel's
  // right edge (minus margin) instead of past it.
  expect(historyDialog.style.width).toBe('260px')
  expect(historyDialog.style.transform).toBe('translate(-170px, 0px)')

  const left = anchorRect.left - 170
  expect(left).toBeGreaterThanOrEqual(detailsPanelRect.left)
  expect(left + 260).toBeLessThanOrEqual(detailsPanelRect.right)

  rectSpy.mockRestore()
})

it('keeps the History popover from overflowing the panel when resizing east on a panel narrower than the minimum popover width', async () => {
  const user = userEvent.setup()
  // The whole panel only has 200px of usable width (220 - 2*10 margin),
  // under the 260px minimum -- the popover already starts narrower than
  // 260px here (verified below) rather than at the forced minimum.
  const detailsPanelRect = { left: 0, right: 220, top: 0, bottom: 400, width: 220, height: 400, x: 0, y: 0, toJSON() {} }
  const anchorRect = { left: 100, right: 140, top: 40, bottom: 70, width: 40, height: 30, x: 100, y: 40, toJSON() {} }
  const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return typeof this.className === 'string' && this.className.includes('detailsPanel')
      ? detailsPanelRect
      : anchorRect
  })

  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByRole('button', { name: 'Course offering' })

  await user.click(screen.getByRole('button', { name: 'History' }))
  const historyDialog = await screen.findByRole('dialog')
  expect(historyDialog.style.width).toBe('200px')

  // Drag the east handle hard to the right, well past what the panel can
  // fit -- previously this snapped width back up to the 260px minimum,
  // pushing the right edge past the panel's border.
  const eastHandle = historyDialog.querySelector('[class*="historyResizeE"]')
  fireEvent.mouseDown(eastHandle, { clientX: 140, clientY: 55 })
  fireEvent.mouseMove(window, { clientX: 300, clientY: 55 })

  expect(historyDialog.style.width).toBe('200px')
  const transform = historyDialog.style.transform
  const offsetX = transform ? Number(transform.match(/-?\d+(\.\d+)?/)[0]) : 0
  const left = anchorRect.left + offsetX
  const width = Number(historyDialog.style.width.replace('px', ''))
  expect(left).toBeGreaterThanOrEqual(detailsPanelRect.left)
  expect(left + width).toBeLessThanOrEqual(detailsPanelRect.right)

  fireEvent.mouseUp(window)
  rectSpy.mockRestore()
})

it('keeps the History popover from overflowing the panel when resizing west on a panel narrower than the minimum popover width', async () => {
  const user = userEvent.setup()
  const detailsPanelRect = { left: 0, right: 220, top: 0, bottom: 400, width: 220, height: 400, x: 0, y: 0, toJSON() {} }
  const anchorRect = { left: 100, right: 140, top: 40, bottom: 70, width: 40, height: 30, x: 100, y: 40, toJSON() {} }
  const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return typeof this.className === 'string' && this.className.includes('detailsPanel')
      ? detailsPanelRect
      : anchorRect
  })

  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByRole('button', { name: 'Course offering' })

  await user.click(screen.getByRole('button', { name: 'History' }))
  const historyDialog = await screen.findByRole('dialog')
  expect(historyDialog.style.width).toBe('200px')

  // Drag the west handle hard to the left -- previously this also snapped
  // width back up to 260px, pushing the left edge past the panel's border.
  const westHandle = historyDialog.querySelector('[class*="historyResizeW"]')
  fireEvent.mouseDown(westHandle, { clientX: 10, clientY: 55 })
  fireEvent.mouseMove(window, { clientX: -200, clientY: 55 })

  expect(historyDialog.style.width).toBe('200px')
  const transform = historyDialog.style.transform
  const offsetX = transform ? Number(transform.match(/-?\d+(\.\d+)?/)[0]) : 0
  const left = anchorRect.left + offsetX
  const width = Number(historyDialog.style.width.replace('px', ''))
  expect(left).toBeGreaterThanOrEqual(detailsPanelRect.left)
  expect(left + width).toBeLessThanOrEqual(detailsPanelRect.right)

  fireEvent.mouseUp(window)
  rectSpy.mockRestore()
})

it('creates an exam scoped to the selected course and its current offering', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await selectOffering(user, 'Fall 2026')

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByRole('button', { name: 'Create Exam' })
  await user.click(within(workspace).getByRole('button', { name: 'Create Exam' }))

  expect(mockNavigate).toHaveBeenCalledWith(
    '/exams/new',
    expect.objectContaining({ state: expect.objectContaining({ offeringId: 10 }) })
  )
})

it('sends Create Question Bank to the main Question Banks page with the course preselected', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByRole('button', { name: 'Create Question Bank' })
  await user.click(within(workspace).getByRole('button', { name: 'Create Question Bank' }))

  expect(mockNavigate).toHaveBeenCalledWith('/question-banks', {
    state: { openCreateBank: true, courseId: '1' },
  })
})

it('prompts to create an offering first when a course has no offerings, instead of Create Exam', async () => {
  fetchCourseOfferings.mockResolvedValue({ data: [] })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))

  const workspace = screen.getByLabelText('Course workspace')
  await within(workspace).findByText('Create a course offering first to add exams.')
  expect(within(workspace).queryByRole('button', { name: 'Create Exam' })).not.toBeInTheDocument()
})

it('archives the selected course from the course actions icon and clears the selection', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByText('COSC111'))
  await screen.findByRole('button', { name: 'Course offering' })

  await user.click(screen.getByRole('button', { name: 'Archive Course' }))

  await waitFor(() => expect(archiveCourse).toHaveBeenCalledWith('1'))
  await waitFor(() =>
    expect(screen.getByLabelText('Course workspace')).toHaveTextContent('Select a course to get started')
  )
})

it('unarchives an archived course from the course actions icon', async () => {
  fetchCourse.mockResolvedValue({
    data: {
      course_id: 3,
      created_by_user_id: 1,
      course_code: 'COSC305',
      course_name: 'Web Development',
      status: 'archived',
    },
  })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByRole('tab', { name: 'Archived' }))
  await user.click(screen.getByText('COSC305'))
  await screen.findByRole('button', { name: 'Unarchive Course' })

  await user.click(screen.getByRole('button', { name: 'Unarchive Course' }))

  await waitFor(() => expect(unarchiveCourse).toHaveBeenCalledWith('3'))
})

it('immediately reflects a course and its restored offerings as active after unarchiving, without reselecting the course', async () => {
  // Stateful fakes: unarchiveCourse flips both the course and its offering
  // (mirroring the backend's cascade-restore), and fetchCourse /
  // fetchCourseOfferings always report the current state -- this is what
  // exposes the bug where the UI kept showing the pre-unarchive (archived)
  // snapshot until the course was deselected and reselected.
  const courseState = {
    course_id: 3,
    created_by_user_id: 1,
    course_code: 'COSC305',
    course_name: 'Web Development',
    status: 'archived',
  }
  const offeringsData = [
    { offering_id: 20, term: 'Fall', year: 2026, section: '001', status: 'archived' },
  ]
  fetchCourse.mockImplementation(() => Promise.resolve({ data: { ...courseState } }))
  fetchCourseOfferings.mockImplementation(() => Promise.resolve({ data: [...offeringsData] }))
  unarchiveCourse.mockImplementation(() => {
    courseState.status = 'active'
    offeringsData.forEach((offering) => { offering.status = 'active' })
    return Promise.resolve({ data: { ...courseState } })
  })

  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('COSC111')
  await user.click(screen.getByRole('tab', { name: 'Archived' }))
  await user.click(screen.getByText('COSC305'))
  await screen.findByRole('button', { name: 'Unarchive Course' })

  // Archived offerings aren't selectable -- the picker still reports none
  // available.
  const trigger = screen.getByRole('button', { name: 'Course offering' })
  expect(within(trigger).getByText('No offerings yet')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Unarchive Course' }))
  await waitFor(() => expect(unarchiveCourse).toHaveBeenCalledWith('3'))

  // The restored offering becomes pickable right away, without needing to
  // deselect and reselect the course (it stays unpicked until asked for)...
  await waitFor(() => {
    expect(within(trigger).getByText('Select a Course Offering')).toBeInTheDocument()
  })
  await selectOffering(user, 'Fall 2026')
  expect(within(trigger).getByText('Fall 2026')).toBeInTheDocument()
  await user.click(trigger)

  // ...and the course itself is no longer treated as archived.
  expect(screen.getByRole('button', { name: 'Archive Course' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Unarchive Course' })).not.toBeInTheDocument()
})
