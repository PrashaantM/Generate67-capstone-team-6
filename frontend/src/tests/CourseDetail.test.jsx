import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import CourseDetail from '../pages/CourseDetail'
import { fetchCourse, fetchCourseOfferings } from '../api/courses'
import { fetchRoster } from '../api/roster'
import { fetchQuestionBanks } from '../api/question_bank'
import { fetchExams } from '../api/client'

vi.mock('../api/courses', () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  createCourseOffering: vi.fn(),
  updateCourseOffering: vi.fn(),
  archiveCourseOffering: vi.fn(),
  unarchiveCourseOffering: vi.fn(),
}))

vi.mock('../api/roster', () => ({
  fetchRoster: vi.fn(),
  addRosterStudent: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
}))

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
}))

const COURSE = {
  course_id: 1,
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

function renderCourseDetail(initialPath = '/courses/1') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/courses/:courseId" element={<CourseDetail />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchQuestionBanks.mockResolvedValue({ data: [] })
  fetchExams.mockResolvedValue({ data: [] })
  fetchRoster.mockResolvedValue([])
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
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: { ...COURSE, status: 'archived' } })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ New Bank' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ New Exam' })).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Roster actions' }))
    expect(screen.queryByRole('menuitem', { name: 'Add Student' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Manage Roster (CSV import)' })).not.toBeInTheDocument()
  })

  it('hides roster mutation actions when the selected offering is archived, even if the course is active', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ARCHIVED_OFFERING] })

    renderCourseDetail()

    expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ New Bank' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ New Exam' })).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Roster actions' }))
    expect(screen.queryByRole('menuitem', { name: 'Add Student' })).not.toBeInTheDocument()
  })

  it('shows roster mutation, new bank, and new exam actions for an active course and offering', async () => {
    const user = userEvent.setup()
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ACTIVE_OFFERING] })

    renderCourseDetail()

    expect((await screen.findAllByRole('button', { name: '+ New Bank' })).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: '+ New Exam' }).length).toBeGreaterThan(0)

    expect(screen.getAllByRole('button', { name: 'Add Student' }).length).toBeGreaterThan(0)

    await user.click(await screen.findByRole('button', { name: 'Roster actions' }))
    expect(screen.getByRole('menuitem', { name: 'Manage Roster (CSV import)' })).toBeInTheDocument()
  })

  it('hides the empty-state Add Student action when the offering is archived', async () => {
    fetchCourse.mockResolvedValue({ data: COURSE })
    fetchCourseOfferings.mockResolvedValue({ data: [ARCHIVED_OFFERING] })
    fetchRoster.mockResolvedValue([])

    renderCourseDetail()

    expect(await screen.findByText('No students yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Student' })).not.toBeInTheDocument()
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
