import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import CourseDetail from '../pages/CourseDetail'
import { fetchCourse, fetchCourseMembers, fetchCourseOfferings } from '../api/courses'
import { fetchRoster, removeRosterStudent, updateRosterStudent } from '../api/roster'
import { fetchOfferingBanks, updateBankStatus } from '../api/question_bank'
import { fetchExams, fetchQuestions } from '../api/client'

vi.mock('../api/courses', () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  createCourseOffering: vi.fn(),
  updateCourseOffering: vi.fn(),
  archiveCourseOffering: vi.fn(),
  unarchiveCourseOffering: vi.fn(),
  fetchCourseMembers: vi.fn(),
  addCourseMember: vi.fn(),
  removeCourseMember: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { user_id: 1, email: 'instructor@example.com' } }),
}))

vi.mock('../api/roster', () => ({
  fetchRoster: vi.fn(),
  addRosterStudent: vi.fn(),
  removeRosterStudent: vi.fn(),
  updateRosterStudent: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchOfferingBanks: vi.fn(),
  updateBankStatus: vi.fn(),
}))

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
  fetchQuestions: vi.fn(() => Promise.resolve({ data: [] })),
  downloadQuestionBankExport: vi.fn(),
}))

const COURSE = {
  course_id: 1,
  created_by_user_id: 1,
  course_code: 'COSC499',
  course_name: 'Capstone Project',
  course_description: 'ExamForge course',
  status: 'active',
}

const ACTIVE_OFFERING = {
  offering_id: 10,
  course_id: 1,
  term: 'Winter Term 1',
  year: 2026,
  section: '001',
  start_date: null,
  end_date: null,
  status: 'active',
}

const ARCHIVED_OFFERING = {
  offering_id: 20,
  course_id: 1,
  term: 'Fall Term',
  year: 2025,
  section: '001',
  start_date: null,
  end_date: null,
  status: 'archived',
}

function LocationProbe() {
  const location = useLocation()
  return (
    <div data-testid="location-probe">
      {location.pathname}{location.search}
      <span data-testid="location-state">{JSON.stringify(location.state)}</span>
    </div>
  )
}

function renderCourseDetail(initialPath = '/courses/1') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/courses/:courseId" element={<CourseDetail />} />
        <Route path="/courses/:courseId/banks" element={<LocationProbe />} />
        <Route path="/offerings/:offeringId/roster" element={<LocationProbe />} />
        <Route path="/exams/new" element={<LocationProbe />} />
        <Route path="/exams/:examId/analysis" element={<LocationProbe />} />
        <Route path="/exams/:examId" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchOfferingBanks.mockResolvedValue([])
  fetchExams.mockResolvedValue({ data: [] })
  fetchRoster.mockResolvedValue([])
  fetchCourseMembers.mockResolvedValue({ data: [] })
  removeRosterStudent.mockResolvedValue(undefined)
  updateBankStatus.mockResolvedValue({ data: {} })
})

describe('CourseDetail breadcrumb', () => {
  it('shows the course name when no offering is selected', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [] })

    renderCourseDetail('/courses/1')

    expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
    expect(screen.getByText('Capstone Project', { selector: 'span' })).toBeInTheDocument()
  })

  it('shows the selected offering label when an offering is in the URL', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail('/courses/1?offering=10')

    expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
    expect(
      screen.getByText('Winter Term 1 2026 · Section 001', { selector: 'span' })
    ).toBeInTheDocument()
  })
})

describe('CourseDetail roster mutation guards', () => {
  it('hides roster mutation, new bank, and new exam actions when the course is archived', async () => {
    fetchCourse.mockResolvedValue({ data: { ...COURSE, status: 'archived' } })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Question Bank' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Exam' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add/import students' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manage Roster (CSV import)' })).not.toBeInTheDocument()
  })

  it('hides roster mutation actions when the selected offering is archived, even if the course is active', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ARCHIVED_OFFERING] })

    renderCourseDetail()

    expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Question Bank' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Exam' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add/import students' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manage Roster (CSV import)' })).not.toBeInTheDocument()
  })

  it('shows roster mutation, new bank, and new exam actions for an active course and offering', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    expect(await screen.findAllByRole('button', { name: 'Add Question Bank' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Add Exam' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Add/import students' })).toHaveLength(1)
  })

  it('navigates to /exams/new with the selected offering when Add Exam is clicked', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    const addExamButton = await screen.findByRole('button', { name: 'Add Exam' })
    await userEvent.click(addExamButton)

    expect(await screen.findByTestId('location-probe')).toHaveTextContent('/exams/new')
    expect(screen.getByTestId('location-state')).toHaveTextContent(
      `{"offeringId":${ACTIVE_OFFERING.offering_id}`
    )
  })

  it('hides the empty-state Add Student action when the offering is archived', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ARCHIVED_OFFERING] })
    fetchRoster.mockResolvedValue([])

    renderCourseDetail()

    expect(await screen.findByText('No students yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add/import students' })).not.toBeInTheDocument()
  })
})

describe('CourseDetail Add/import students navigation', () => {
  it('navigates straight to the roster page when Add/import students is clicked', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    await user.click(await screen.findByRole('button', { name: 'Add/import students' }))

    await waitFor(() => {
      expect(screen.getByTestId('location-probe')).toHaveTextContent(
        '/offerings/10/roster?courseId=1'
      )
    })
  })
})

describe('CourseDetail roster loading race', () => {
  it('only displays the roster for the most recently selected offering', async () => {
    const user = userEvent.setup()
    const secondOffering = { ...ACTIVE_OFFERING, offering_id: 11, term: 'Winter Term 2' }

    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING, secondOffering] })

    let resolveFirstOffering
    const firstOfferingPromise = new Promise((resolve) => {
      resolveFirstOffering = resolve
    })

    fetchRoster.mockImplementation((offeringId) => {
      if (offeringId === ACTIVE_OFFERING.offering_id) return firstOfferingPromise
      if (offeringId === secondOffering.offering_id) {
        return Promise.resolve([
          { offering_roster_id: 2, first_name: 'Beta', last_name: 'Student', student_number: 'B2' },
        ])
      }
      throw new Error(`Unexpected offeringId ${offeringId}`)
    })

    renderCourseDetail()

    await screen.findByRole('heading', { name: 'Capstone Project' })

    const offeringSelect = screen.getByRole('combobox', { name: /offering/i })
    await user.selectOptions(offeringSelect, String(secondOffering.offering_id))

    await waitFor(() => {
      expect(screen.getByText('Beta Student')).toBeInTheDocument()
    })

    resolveFirstOffering([
      { offering_roster_id: 1, first_name: 'Alpha', last_name: 'Student', student_number: 'A1' },
    ])

    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(screen.getByText('Beta Student')).toBeInTheDocument()
    expect(screen.queryByText('Alpha Student')).not.toBeInTheDocument()
  })
})

describe('CourseDetail duplicate action buttons', () => {
  it('does not render the course description on the course detail page', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    await screen.findByRole('heading', { name: 'Capstone Project' })
    expect(screen.queryByText(COURSE.course_description)).not.toBeInTheDocument()
  })

  it('shows only one Add New Offering action, not a duplicate empty-state button', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [] })

    renderCourseDetail()

    await screen.findByText('No offerings yet')
    expect(screen.getAllByRole('button', { name: 'Add New Offering' })).toHaveLength(1)
  })

  it('hides Add New Offering for co-instructors who do not own the course', async () => {
    fetchCourse.mockResolvedValue({
      data: { ...COURSE, created_by_user_id: 99 },
    })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    await screen.findByRole('heading', { name: 'Capstone Project' })
    expect(screen.queryByRole('button', { name: 'Add New Offering' })).not.toBeInTheDocument()
  })

  it('does not duplicate the plus-icon action with a second empty-state button', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    await screen.findByText('No students yet')
    await screen.findByText('No question banks yet')
    await screen.findByText('No exams for this offering')

    expect(screen.getAllByRole('button', { name: 'Add/import students' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Add Question Bank' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Add Exam' })).toHaveLength(1)
  })
})

describe('CourseDetail roster deletion', () => {
  const STUDENT = {
    offering_roster_id: 1,
    student_id: 55,
    first_name: 'Max',
    last_name: 'Oberhellman',
    student_number: '12345678',
  }

  it('removes a student from the roster', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchRoster.mockResolvedValue([STUDENT])

    renderCourseDetail()

    await screen.findByText('Max Oberhellman')
    await user.click(screen.getByRole('button', { name: 'Remove Max Oberhellman' }))

    await waitFor(() => {
      expect(removeRosterStudent).toHaveBeenCalledWith(10, 55)
    })
  })

  it('shows a fallback error message when removal fails', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchRoster.mockResolvedValue([STUDENT])
    removeRosterStudent.mockRejectedValue(new Error('network error'))

    renderCourseDetail()

    await screen.findByText('Max Oberhellman')
    await user.click(screen.getByRole('button', { name: 'Remove Max Oberhellman' }))

    expect(await screen.findByText('Failed to remove student.')).toBeInTheDocument()
  })

  it('hides the remove action when the offering is archived', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ARCHIVED_OFFERING] })
    fetchRoster.mockResolvedValue([STUDENT])

    renderCourseDetail()

    await screen.findByText('Max Oberhellman')
    expect(screen.queryByRole('button', { name: 'Remove Max Oberhellman' })).not.toBeInTheDocument()
  })
})

describe('CourseDetail student info popover', () => {
  const STUDENT = {
    offering_roster_id: 1,
    student_id: 55,
    first_name: 'Max',
    last_name: 'Oberhellman',
    student_number: '12345678',
    email: 'max@example.com',
    enrolled_at: '2026-01-15T00:00:00Z',
  }

  it('shows the student\'s info in a popover when their row is clicked', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchRoster.mockResolvedValue([STUDENT])

    renderCourseDetail()

    await screen.findByText('Max Oberhellman')
    await user.click(screen.getByRole('button', { name: /^Max Oberhellman/ }))

    const popover = await screen.findByRole('dialog')
    expect(within(popover).getByText('12345678')).toBeInTheDocument()
    expect(within(popover).getByText('max@example.com')).toBeInTheDocument()
  })

  it('does not render a backdrop, so other page controls stay clickable', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchRoster.mockResolvedValue([STUDENT])

    renderCourseDetail()

    await screen.findByText('Max Oberhellman')
    await user.click(screen.getByRole('button', { name: /^Max Oberhellman/ }))
    await screen.findByRole('dialog')

    expect(screen.queryByRole('presentation')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove Max Oberhellman' }))
    await waitFor(() => {
      expect(removeRosterStudent).toHaveBeenCalledWith(10, 55)
    })
  })

  it('closes the popover when its close button is clicked', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchRoster.mockResolvedValue([STUDENT])

    renderCourseDetail()

    await screen.findByText('Max Oberhellman')
    await user.click(screen.getByRole('button', { name: /^Max Oberhellman/ }))
    await screen.findByRole('dialog')

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes the popover when clicking outside of it', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchRoster.mockResolvedValue([STUDENT])

    renderCourseDetail()

    await screen.findByText('Max Oberhellman')
    await user.click(screen.getByRole('button', { name: /^Max Oberhellman/ }))
    await screen.findByRole('dialog')

    await user.click(document.body)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a fallback error message through rosterError when an inline field update is rejected', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchRoster.mockResolvedValue([STUDENT])
    updateRosterStudent.mockRejectedValue(new Error('network error'))

    renderCourseDetail()

    await screen.findByText('Max Oberhellman')
    await user.click(screen.getByRole('button', { name: /^Max Oberhellman/ }))
    const popover = await screen.findByRole('dialog')

    const emailField = within(popover).getByText('max@example.com')
    await user.dblClick(emailField)
    const emailInput = within(popover).getByRole('textbox', { name: 'Email' })
    await user.clear(emailInput)
    await user.type(emailInput, 'new@example.com')
    await user.tab()

    expect(await screen.findByText('Failed to update student.')).toBeInTheDocument()
    expect(updateRosterStudent).toHaveBeenCalledWith(10, 55, { email: 'new@example.com' })
    // The field stays open for retry since EditableText keeps editing on a rejected save.
    expect(within(popover).getByRole('textbox', { name: 'Email' })).toBeInTheDocument()
  })
})

describe('CourseDetail question bank archiving', () => {
  const BANK = { bank_id: 5, bank_name: 'Midterm Bank', question_count: 3 }

  it('requests only active banks assigned to the selected offering', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchOfferingBanks.mockResolvedValue([])

    renderCourseDetail()

    await waitFor(() => {
      expect(fetchOfferingBanks).toHaveBeenCalledWith(10, { status: 'active' })
    })
  })

  it('does not show Export All Question Banks when there are no banks', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchOfferingBanks.mockResolvedValue([])

    renderCourseDetail()

    await waitFor(() => expect(fetchOfferingBanks).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Export All Question Banks' })).not.toBeInTheDocument()
  })

  it('opens the export modal for every bank assigned to the offering', async () => {
    const user = userEvent.setup()
    const SECOND_BANK = { bank_id: 6, bank_name: 'Final Bank', question_count: 1 }
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchOfferingBanks.mockResolvedValue([BANK, SECOND_BANK])

    renderCourseDetail()

    await screen.findByText('Midterm Bank')
    await user.click(screen.getByRole('button', { name: 'Export All Question Banks' }))

    expect(await screen.findByText('Export All Question Banks', { selector: 'h3' })).toBeInTheDocument()
    await waitFor(() => expect(fetchQuestions).toHaveBeenCalledWith(5, 'active'))
    await waitFor(() => expect(fetchQuestions).toHaveBeenCalledWith(6, 'active'))
  })

  it('archives a bank and removes it from the active list', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchOfferingBanks
      .mockResolvedValueOnce([BANK])
      .mockResolvedValueOnce([])

    renderCourseDetail()

    await screen.findByText('Midterm Bank')
    await user.click(screen.getByRole('button', { name: 'Archive Midterm Bank' }))

    await waitFor(() => {
      expect(updateBankStatus).toHaveBeenCalledWith(5, '1', 'archived')
    })

    await waitFor(() => {
      expect(screen.queryByText('Midterm Bank')).not.toBeInTheDocument()
    })
  })

  it('shows a fallback error message when archiving fails', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchOfferingBanks.mockResolvedValue([BANK])
    updateBankStatus.mockRejectedValue(new Error('network error'))

    renderCourseDetail()

    await screen.findByText('Midterm Bank')
    await user.click(screen.getByRole('button', { name: 'Archive Midterm Bank' }))

    expect(await screen.findByText('Failed to archive question bank.')).toBeInTheDocument()
  })

  it('hides the archive action when the offering is archived', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ARCHIVED_OFFERING] })
    fetchOfferingBanks.mockResolvedValue([BANK])

    renderCourseDetail()

    await screen.findByText('Midterm Bank')
    expect(screen.queryByRole('button', { name: 'Archive Midterm Bank' })).not.toBeInTheDocument()
  })

  it('navigates to Manage Question Banks with the selected offering in the query string', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
    fetchOfferingBanks.mockResolvedValue([])

    renderCourseDetail()

    const addButton = await screen.findByRole('button', { name: 'Add Question Bank' })
    await user.click(addButton)

    await waitFor(() => {
      expect(screen.getByTestId('location-probe')).toHaveTextContent(
        '/courses/1/banks?offeringId=10'
      )
    })
  })
})

describe('CourseDetail analysis availability', () => {
  beforeEach(() => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })
  })

  it('derives analysis availability from exam status using one exam-list request', async () => {
    const user = userEvent.setup()

    fetchExams.mockResolvedValue({
      data: [
        {
          exam_id: 101,
          offering_id: ACTIVE_OFFERING.offering_id,
          exam_title: 'Midterm With Results',
          status: 'analytics_available',
        },
        {
          exam_id: 102,
          offering_id: ACTIVE_OFFERING.offering_id,
          exam_title: 'Midterm Without Results',
          status: 'completed',
        },
      ],
    })

    renderCourseDetail(
      `/courses/${COURSE.course_id}?offering=${ACTIVE_OFFERING.offering_id}`
    )

    const availableButton = await screen.findByRole('button', {
      name: 'Midterm With Results: analysis available',
    })

    expect(
      screen.getByRole('button', {
        name: 'Midterm Without Results: analysis unavailable',
      })
    ).toBeInTheDocument()

    await user.click(availableButton)

    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      '/exams/101/analysis'
    )

    expect(fetchExams).toHaveBeenCalledTimes(1)
  })

  it('does not navigate when the exam status has no available analysis', async () => {
    const user = userEvent.setup()

    fetchExams.mockResolvedValue({
      data: [
        {
          exam_id: 102,
          offering_id: ACTIVE_OFFERING.offering_id,
          exam_title: 'Midterm Without Results',
          status: 'completed',
        },
      ],
    })

    renderCourseDetail(
      `/courses/${COURSE.course_id}?offering=${ACTIVE_OFFERING.offering_id}`
    )

    await user.click(
      await screen.findByRole('button', {
        name: 'Midterm Without Results: analysis unavailable',
      })
    )

    expect(
      screen.getByText(
        "No analysis is available for Midterm Without Results. Import and process this exam's results from the Exams page."
      )
    ).toBeInTheDocument()

    expect(screen.queryByTestId('location-probe')).not.toBeInTheDocument()
    expect(fetchExams).toHaveBeenCalledTimes(1)
  })

  it('shows a retryable error instead of marking exams unavailable when the exam list fails', async () => {
    const user = userEvent.setup()

    fetchExams
      .mockRejectedValueOnce(new Error('Network failure'))
      .mockResolvedValueOnce({
        data: [
          {
            exam_id: 101,
            offering_id: ACTIVE_OFFERING.offering_id,
            exam_title: 'Recovered Midterm',
            status: 'analytics_available',
          },
        ],
      })

    renderCourseDetail(
      `/courses/${COURSE.course_id}?offering=${ACTIVE_OFFERING.offering_id}`
    )

    expect(
      await screen.findByText(
        'Unable to load exams and determine analysis availability.'
      )
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try Again' }))

    expect(
      await screen.findByRole('button', {
        name: 'Recovered Midterm: analysis available',
      })
    ).toBeInTheDocument()

    expect(fetchExams).toHaveBeenCalledTimes(2)
  })
})