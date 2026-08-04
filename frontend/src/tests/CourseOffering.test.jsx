import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import CourseDetail from '../pages/CourseDetail'
import {
  archiveCourseOffering,
  createCourseOffering,
  fetchCourse,
  fetchCourseOfferings,
  unarchiveCourseOffering,
  updateCourseOffering,
} from '../api/courses'
import { fetchRoster } from '../api/roster'
import { fetchOfferingBanks } from '../api/question_bank'
import { fetchExams } from '../api/client'

vi.mock('../api/courses', () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  createCourseOffering: vi.fn(),
  updateCourseOffering: vi.fn(),
  archiveCourseOffering: vi.fn(),
  unarchiveCourseOffering: vi.fn(),
  fetchCourseMembers: vi.fn(() => Promise.resolve({ data: [] })),
  addCourseMember: vi.fn(),
  removeCourseMember: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { user_id: 1, email: 'instructor@example.com' } }),
}))

vi.mock('../api/roster', () => ({
  fetchRoster: vi.fn(),
  addRosterStudent: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchOfferingBanks: vi.fn(),
}))

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client')
  return {
    ...actual,
    fetchExams: vi.fn(),
  }
})

const course = {
  course_id: 1,
  created_by_user_id: 1,
  course_code: 'COSC499',
  course_name: 'Capstone Project',
  course_description: 'ExamForge course',
  status: 'active',
}

const offerings = [
  {
    offering_id: 10,
    course_id: 1,
    term: 'Winter Term 1',
    year: 2026,
    section: '001',
    start_date: '2026-09-01',
    end_date: '2026-12-15',
    status: 'active',
  },
  {
    offering_id: 11,
    course_id: 1,
    term: 'Summer Term 1',
    year: 2025,
    section: '002',
    start_date: null,
    end_date: null,
    status: 'archived',
  },
]

function renderCourseDetail() {
  return render(
    <MemoryRouter initialEntries={['/courses/1']}>
      <Routes>
        <Route path="/courses/:courseId" element={<CourseDetail />} />
      </Routes>
    </MemoryRouter>
  )
}

async function openOfferingMenu(user) {
  await user.click(await screen.findByRole('button', { name: 'Offering actions' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchCourse.mockResolvedValue({ data: course })
  fetchCourseOfferings.mockResolvedValue({ data: offerings })
  fetchRoster.mockResolvedValue([])
  fetchOfferingBanks.mockResolvedValue([])
  fetchExams.mockResolvedValue({ data: [] })
})

it('loads course offerings for a course into the offering dropdown', async () => {
  renderCourseDetail()

  expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
  expect(screen.getByRole('option', { name: 'Winter Term 1 2026 · Section 001' })).toBeInTheDocument()
  expect(screen.getByRole('option', { name: 'Summer Term 1 2025 · Section 002' })).toBeInTheDocument()
  expect(fetchCourse).toHaveBeenCalledWith('1')
  expect(fetchCourseOfferings).toHaveBeenCalledWith('1')
})

it('defaults to the first active offering and loads its roster', async () => {
  renderCourseDetail()

  expect(await screen.findByRole('combobox', { name: /offering/i })).toHaveValue('10')
  await waitFor(() => expect(fetchRoster).toHaveBeenCalledWith(10))
})

it('switching the offering dropdown loads that offering\'s roster', async () => {
  const user = userEvent.setup()
  renderCourseDetail()

  await screen.findByRole('combobox', { name: /offering/i })
  await waitFor(() => expect(fetchRoster).toHaveBeenCalledWith(10))

  await user.selectOptions(
    screen.getByRole('combobox', { name: /offering/i }),
    screen.getByRole('option', { name: 'Summer Term 1 2025 · Section 002' })
  )

  await waitFor(() => expect(fetchRoster).toHaveBeenCalledWith(11))
})

it('opens the edit offering modal from the offering actions menu', async () => {
  const user = userEvent.setup()
  updateCourseOffering.mockResolvedValue({ data: offerings[0] })

  renderCourseDetail()

  await screen.findByRole('combobox', { name: /offering/i })
  await openOfferingMenu(user)
  await user.click(screen.getByRole('menuitem', { name: 'Edit Offering' }))

  expect(screen.getByRole('heading', { name: 'Edit Course Offering' })).toBeInTheDocument()
})

it('creates a course offering', async () => {
  const user = userEvent.setup()
  createCourseOffering.mockResolvedValue({ data: offerings[0] })

  renderCourseDetail()

  await user.click(await screen.findByRole('button', { name: /add new offering/i }))

  const modal = screen.getByRole('heading', { name: 'Create Course Offering' }).closest('div')

  await user.click(within(modal).getByLabelText('Winter Term 1'))
  await user.type(within(modal).getByLabelText(/year/i), '2026')
  await user.type(within(modal).getByLabelText(/section/i), '001')
  await user.type(within(modal).getByLabelText(/start date/i), '2026-09-01')
  await user.type(within(modal).getByLabelText(/end date/i), '2026-12-15')

  await user.click(within(modal).getByRole('button', { name: /create offering/i }))

  await waitFor(() => {
    expect(createCourseOffering).toHaveBeenCalledWith('1', {
      course_id: 1,
      term: 'Winter Term 1',
      year: 2026,
      section: '001',
      start_date: '2026-09-01',
      end_date: '2026-12-15',
    })
  })
})

it('shows backend validation message when course offering creation fails', async () => {
  const user = userEvent.setup()
  createCourseOffering.mockRejectedValue({
    response: {
      data: {
        detail: 'A course offering with this section, term, and year already exists.',
      },
    },
  })

  renderCourseDetail()

  await user.click(await screen.findByRole('button', { name: /add new offering/i }))

  const modal = screen.getByRole('heading', { name: 'Create Course Offering' }).closest('div')

  await user.click(within(modal).getByLabelText('Winter Term 1'))
  await user.type(within(modal).getByLabelText(/year/i), '2026')
  await user.type(within(modal).getByLabelText(/section/i), '001')

  await user.click(within(modal).getByRole('button', { name: /create offering/i }))

  expect(await screen.findAllByText('A course offering with this section, term, and year already exists.')).toHaveLength(1)
})

it('shows fallback message when course offering creation fails without backend detail', async () => {
  const user = userEvent.setup()
  createCourseOffering.mockRejectedValue(new Error('Network error'))

  renderCourseDetail()

  await user.click(await screen.findByRole('button', { name: /add new offering/i }))

  const modal = screen.getByRole('heading', { name: 'Create Course Offering' }).closest('div')

  await user.click(within(modal).getByLabelText('Winter Term 1'))
  await user.type(within(modal).getByLabelText(/year/i), '2026')
  await user.type(within(modal).getByLabelText(/section/i), '001')

  await user.click(within(modal).getByRole('button', { name: /create offering/i }))

  expect(await screen.findAllByText('Failed to create course offering.')).toHaveLength(1)
})

it('edits a course offering', async () => {
  const user = userEvent.setup()
  updateCourseOffering.mockResolvedValue({ data: offerings[0] })

  renderCourseDetail()

  await screen.findByRole('combobox', { name: /offering/i })
  await openOfferingMenu(user)
  await user.click(screen.getByRole('menuitem', { name: 'Edit Offering' }))

  const modal = screen.getByRole('heading', { name: 'Edit Course Offering' }).closest('div')

  const sectionInput = within(modal).getByLabelText(/section/i)
  await user.clear(sectionInput)
  await user.type(sectionInput, '003')

  await user.click(within(modal).getByRole('button', { name: /save offering/i }))

  await waitFor(() => {
    expect(updateCourseOffering).toHaveBeenCalledWith('1', 10, {
      course_id: 1,
      term: 'Winter Term 1',
      year: 2026,
      section: '003',
      start_date: '2026-09-01',
      end_date: '2026-12-15',
    })
  })
})

it('shows backend validation message when course offering update fails', async () => {
  const user = userEvent.setup()
  updateCourseOffering.mockRejectedValue({
    response: {
      data: {
        detail: 'A course offering with this section, term, and year already exists.',
      },
    },
  })

  renderCourseDetail()

  await screen.findByRole('combobox', { name: /offering/i })
  await openOfferingMenu(user)
  await user.click(screen.getByRole('menuitem', { name: 'Edit Offering' }))

  const modal = screen.getByRole('heading', { name: 'Edit Course Offering' }).closest('div')

  const sectionInput = within(modal).getByLabelText(/section/i)
  await user.clear(sectionInput)
  await user.type(sectionInput, '002')

  await user.click(within(modal).getByRole('button', { name: /save offering/i }))

  expect(await screen.findAllByText('A course offering with this section, term, and year already exists.')).toHaveLength(1)
})

it('shows fallback message when course offering update fails without backend detail', async () => {
  const user = userEvent.setup()
  updateCourseOffering.mockRejectedValue(new Error('Network error'))

  renderCourseDetail()

  await screen.findByRole('combobox', { name: /offering/i })
  await openOfferingMenu(user)
  await user.click(screen.getByRole('menuitem', { name: 'Edit Offering' }))

  const modal = screen.getByRole('heading', { name: 'Edit Course Offering' }).closest('div')

  const sectionInput = within(modal).getByLabelText(/section/i)
  await user.clear(sectionInput)
  await user.type(sectionInput, '003')

  await user.click(within(modal).getByRole('button', { name: /save offering/i }))

  expect(await screen.findAllByText('Failed to update course offering.')).toHaveLength(1)
})

it('archives an active course offering', async () => {
  const user = userEvent.setup()
  archiveCourseOffering.mockResolvedValue({ data: { ...offerings[0], status: 'archived' } })

  renderCourseDetail()

  await screen.findByRole('combobox', { name: /offering/i })
  await openOfferingMenu(user)
  await user.click(screen.getByRole('menuitem', { name: 'Archive Offering' }))

  await waitFor(() => {
    expect(archiveCourseOffering).toHaveBeenCalledWith('1', 10)
  })
})

it('unarchives an archived course offering', async () => {
  const user = userEvent.setup()
  unarchiveCourseOffering.mockResolvedValue({ data: { ...offerings[1], status: 'active' } })

  renderCourseDetail()

  await user.selectOptions(
    await screen.findByRole('combobox', { name: /offering/i }),
    screen.getByRole('option', { name: 'Summer Term 1 2025 · Section 002' })
  )

  await openOfferingMenu(user)
  await user.click(screen.getByRole('menuitem', { name: 'Unarchive Offering' }))

  await waitFor(() => {
    expect(unarchiveCourseOffering).toHaveBeenCalledWith('1', 11)
  })
})

it('disables unarchive offering action when the course is archived', async () => {
  const user = userEvent.setup()
  fetchCourse.mockResolvedValue({ data: { ...course, status: 'archived' } })
  fetchCourseOfferings.mockResolvedValue({ data: offerings })

  renderCourseDetail()

  await user.selectOptions(
    await screen.findByRole('combobox', { name: /offering/i }),
    screen.getByRole('option', { name: 'Summer Term 1 2025 · Section 002' })
  )

  await openOfferingMenu(user)

  expect(screen.getByRole('menuitem', { name: 'Unarchive Offering' })).toBeDisabled()
})

it('disables edit/archive offering actions when the course is archived but the offering is still active', async () => {
  const user = userEvent.setup()
  fetchCourse.mockResolvedValue({ data: { ...course, status: 'archived' } })
  fetchCourseOfferings.mockResolvedValue({
    data: [{ ...offerings[0], status: 'active' }],
  })

  renderCourseDetail()

  await screen.findByRole('combobox', { name: /offering/i })
  await openOfferingMenu(user)

  expect(screen.getByRole('menuitem', { name: 'Edit Offering' })).toBeDisabled()
  expect(screen.getByRole('menuitem', { name: 'Archive Offering' })).toBeDisabled()
})

it('does not disable offering actions when both the course and offering are active', async () => {
  const user = userEvent.setup()
  renderCourseDetail()

  await screen.findByRole('combobox', { name: /offering/i })
  await openOfferingMenu(user)

  expect(screen.getByRole('menuitem', { name: 'Edit Offering' })).not.toBeDisabled()
  expect(screen.getByRole('menuitem', { name: 'Archive Offering' })).not.toBeDisabled()
})

it('allows multiple terms to be selected for an offering', async () => {
  const user = userEvent.setup()
  createCourseOffering.mockResolvedValue({ data: offerings[0] })

  renderCourseDetail()

  await user.click(await screen.findByRole('button', { name: /add new offering/i }))

  const modal = screen.getByRole('heading', { name: 'Create Course Offering' }).closest('div')

  await user.click(within(modal).getByLabelText('Winter Term 1'))
  await user.click(within(modal).getByLabelText('Winter Term 2'))
  await user.type(within(modal).getByLabelText(/year/i), '2026')
  await user.type(within(modal).getByLabelText(/section/i), '001')

  await user.click(within(modal).getByRole('button', { name: /create offering/i }))

  await waitFor(() => {
    expect(createCourseOffering).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({
        term: 'Winter Term 1 and Winter Term 2',
      })
    )
  })
})
