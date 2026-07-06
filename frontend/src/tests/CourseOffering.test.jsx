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

vi.mock('../api/courses', () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  createCourseOffering: vi.fn(),
  updateCourseOffering: vi.fn(),
  archiveCourseOffering: vi.fn(),
  unarchiveCourseOffering: vi.fn(),
}))

const course = {
  course_id: 1,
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

beforeEach(() => {
  vi.clearAllMocks()
  fetchCourse.mockResolvedValue({ data: course })
  fetchCourseOfferings.mockResolvedValue({ data: offerings })
})

it('loads course offerings for a course', async () => {
  renderCourseDetail()

  expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
  expect(screen.getByText('Winter Term 1 2026')).toBeInTheDocument()
  expect(screen.getByText('Summer Term 1 2025')).toBeInTheDocument()
  expect(fetchCourse).toHaveBeenCalledWith('1')
  expect(fetchCourseOfferings).toHaveBeenCalledWith('1')
})

it('creates a course offering', async () => {
  const user = userEvent.setup()
  createCourseOffering.mockResolvedValue({ data: offerings[0] })

  renderCourseDetail()

  await user.click(await screen.findByRole('button', { name: /\+ create offering/i }))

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

it('edits a course offering', async () => {
  const user = userEvent.setup()
  updateCourseOffering.mockResolvedValue({ data: offerings[0] })

  renderCourseDetail()

  await screen.findByText('Winter Term 1 2026')
  await user.click(screen.getByRole('button', { name: 'Edit' }))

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

it('archives an active course offering', async () => {
  const user = userEvent.setup()
  archiveCourseOffering.mockResolvedValue({ data: { ...offerings[0], status: 'archived' } })

  renderCourseDetail()

  await screen.findByText('Winter Term 1 2026')
  await user.click(screen.getByRole('button', { name: 'Archive' }))

  await waitFor(() => {
    expect(archiveCourseOffering).toHaveBeenCalledWith('1', 10)
  })
})

it('unarchives an archived course offering', async () => {
  const user = userEvent.setup()
  unarchiveCourseOffering.mockResolvedValue({ data: { ...offerings[1], status: 'active' } })

  renderCourseDetail()

  await screen.findByText('Summer Term 1 2025')
  await user.click(screen.getByRole('button', { name: 'Unarchive' }))

  await waitFor(() => {
    expect(unarchiveCourseOffering).toHaveBeenCalledWith('1', 11)
  })
})

it('allows multiple terms to be selected for an offering', async () => {
  const user = userEvent.setup()
  createCourseOffering.mockResolvedValue({ data: offerings[0] })

  renderCourseDetail()

  await user.click(await screen.findByRole('button', { name: /\+ create offering/i }))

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

it('shows workspace navigation links for active course offerings', async () => {
  renderCourseDetail()

  await screen.findByText('Winter Term 1 2026')

  expect(screen.getByRole('link', { name: 'Roster' })).toHaveAttribute(
    'href',
    '/offerings/10/roster'
  )

  expect(screen.getByRole('link', { name: 'Question Banks' })).toHaveAttribute(
    'href',
    '/courses/1/banks?offeringId=10'
  )

  expect(screen.getByRole('link', { name: 'Exams' })).toHaveAttribute(
    'href',
    '/exams?courseId=1&offeringId=10'
  )

  expect(screen.getByRole('link', { name: 'Analytics' })).toHaveAttribute(
    'href',
    '/analysis?courseId=1&offeringId=10'
  )

  expect(screen.getByRole('link', { name: 'Results' })).toHaveAttribute(
    'href',
    '/results?courseId=1&offeringId=10'
  )
})

it('does not show workspace navigation links for archived offerings', async () => {
  fetchCourseOfferings.mockResolvedValue({
    data: [offerings[1]],
  })

  renderCourseDetail()

  await screen.findByText('Summer Term 1 2025')

  expect(screen.queryByRole('link', { name: 'Roster' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Question Banks' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Exams' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Analytics' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Results' })).not.toBeInTheDocument()
})