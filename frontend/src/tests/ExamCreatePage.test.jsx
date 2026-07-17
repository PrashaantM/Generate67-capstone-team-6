import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  createExam: vi.fn(),
  fetchExamById: vi.fn(),
  fetchExams: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback = 'Something went wrong.') => {
    const detail = error?.response?.data?.detail
    if (typeof detail === 'string') return detail
    return fallback
  }),
  updateExam: vi.fn(),
}))

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

import {
  createExam,
  fetchExamById,
  fetchExams,
  updateExam,
} from '../api/client'
import {
  fetchCourseOfferings,
  fetchCourses,
} from '../api/courses'
import ExamCreatePage from '../pages/ExamCreatePage'

const courses = [
  {
    course_id: 7,
    course_code: 'COSC 499',
    course_name: 'Capstone',
  },
]

const offerings = [
  {
    offering_id: 33,
    course_id: 7,
    section: '001',
    term: 'Summer',
    year: 2026,
    start_date: '2026-07-01',
    end_date: '2026-08-31',
    status: 'active',
  },
  {
    offering_id: 32,
    course_id: 7,
    section: '002',
    term: 'Summer',
    year: 2026,
    start_date: '2026-07-01',
    end_date: '2026-08-31',
    status: 'active',
  },
]

const exams = [
  {
    exam_id: 36,
    offering_id: 32,
    exam_title: 'Feature 11 Demo Exam',
    exam_date: '2026-07-05',
    total_marks: 0,
    status: 'draft',
    course_id: 7,
    course_name: 'Capstone',
    offering_section: '002',
    offering_term: 'Summer',
    offering_year: 2026,
  },
  {
    exam_id: 37,
    offering_id: 33,
    exam_title: 'Archived Exam',
    exam_date: '2026-10-15',
    total_marks: 100,
    status: 'archived',
  },
]

function renderPage (initialPath = '/exams/new') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/exams/new" element={<ExamCreatePage mode="create" />} />
        <Route path="/exams/:examId/edit" element={<ExamCreatePage mode="edit" />} />
        <Route path="/exams/:examId/build" element={<h1>Builder opened</h1>} />
        <Route path="/exams" element={<h1>Exam list opened</h1>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchExams.mockResolvedValue({ data: exams })
  fetchCourses.mockResolvedValue({ data: courses })
  fetchCourseOfferings.mockResolvedValue({ data: offerings })
  fetchExamById.mockResolvedValue({ data: exams[0] })
  updateExam.mockResolvedValue({ data: exams[0] })
  createExam.mockResolvedValue({
    data: {
      exam_id: 99,
      offering_id: 33,
      exam_title: 'Created Exam',
      exam_date: '2026-07-20',
      total_marks: 10,
      status: 'draft',
    },
  })
})

it('renders create exam metadata form with latest offering prefilled', async () => {
  renderPage()

  expect(await screen.findByRole('heading', { name: 'Create New Exam' })).toBeInTheDocument()
  expect(await screen.findByLabelText(/Course Offering/)).toHaveValue('33')
  expect(screen.getByLabelText(/Target Total Marks/)).toHaveValue(0)
})

it('shows an Exams > New Exam breadcrumb when there is no offering context', async () => {
  renderPage('/exams/new')

  await screen.findByRole('heading', { name: 'Create New Exam' })

  expect(screen.getByRole('link', { name: 'Exams' })).toHaveAttribute('href', '/exams')
  expect(screen.getByText('New Exam', { selector: 'span' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Courses' })).not.toBeInTheDocument()
})

it('shows a Courses > Offering > New Exam breadcrumb when arriving with an offering context', async () => {
  renderPage('/exams/new?offering=33')

  await screen.findByRole('heading', { name: 'Create New Exam' })

  expect(await screen.findByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
  expect(screen.getByRole('link', { name: 'Summer 2026 · Section 001' })).toHaveAttribute(
    'href',
    '/courses/7?offering=33'
  )
  expect(screen.queryByRole('link', { name: 'Exams' })).not.toBeInTheDocument()
})

it('selects the offering from the query context instead of the default latest offering', async () => {
  renderPage('/exams/new?offering=32')

  expect(await screen.findByLabelText(/Course Offering/)).toHaveValue('32')

  fireEvent.change(screen.getByLabelText(/Exam Title/), {
    target: { value: 'Context Exam' },
  })
  fireEvent.change(screen.getByLabelText(/Exam Date/), {
    target: { value: '2026-07-20' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Create Draft and Build' }))

  await waitFor(() => {
    expect(createExam).toHaveBeenCalledWith(expect.objectContaining({
      offering_id: 32,
    }))
  })
})

it('falls back to the default latest offering when the query offering is invalid', async () => {
  renderPage('/exams/new?offering=999')

  expect(await screen.findByLabelText(/Course Offering/)).toHaveValue('33')
})


it('creates first exam when instructor has no existing exams', async () => {
  fetchExams.mockResolvedValue({ data: [] })

  renderPage()

  expect(await screen.findByRole('heading', { name: 'Create New Exam' })).toBeInTheDocument()
  expect(fetchCourses).toHaveBeenCalled()
  expect(fetchCourseOfferings).toHaveBeenCalledWith(7)
  expect(screen.getByLabelText(/Course Offering/)).toHaveValue('33')

  fireEvent.change(screen.getByLabelText(/Exam Title/), {
    target: { value: 'First Exam' },
  })
  fireEvent.change(screen.getByLabelText(/Exam Date/), {
    target: { value: '2026-07-20' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Create Draft and Build' }))

  await waitFor(() => {
    expect(createExam).toHaveBeenCalledWith(expect.objectContaining({
      offering_id: 33,
      exam_title: 'First Exam',
    }))
  })
})

it('creates draft exam from metadata and navigates to builder', async () => {
  renderPage()

  await screen.findByRole('heading', { name: 'Create New Exam' })

  fireEvent.change(screen.getByLabelText(/Exam Title/), {
    target: { value: 'COSC 499 Final Draft' },
  })
  fireEvent.change(screen.getByLabelText(/Exam Date/), {
    target: { value: '2026-07-20' },
  })
  fireEvent.change(screen.getByLabelText(/Target Total Marks/), {
    target: { value: '10' },
  })
  fireEvent.change(screen.getByLabelText(/Instructions/), {
    target: { value: 'Answer all questions.' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Create Draft and Build' }))

  await waitFor(() => {
    expect(createExam).toHaveBeenCalledWith({
      offering_id: 33,
      exam_title: 'COSC 499 Final Draft',
      exam_date: '2026-07-20',
      instructions: 'Answer all questions.',
      total_marks: 10,
    })
  })

  expect(await screen.findByRole('heading', { name: 'Builder opened' })).toBeInTheDocument()
})

it('shows backend validation message when exam creation fails', async () => {
  createExam.mockRejectedValue({
    response: {
      data: {
        detail: 'An exam named "Feature 11 Demo Exam" already exists for this course offering. Choose a different title.',
      },
    },
  })

  renderPage()

  await screen.findByRole('heading', { name: 'Create New Exam' })

  fireEvent.change(screen.getByLabelText(/Exam Title/), {
    target: { value: 'Feature 11 Demo Exam' },
  })
  fireEvent.change(screen.getByLabelText(/Exam Date/), {
    target: { value: '2026-07-20' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Create Draft and Build' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'An exam named "Feature 11 Demo Exam" already exists for this course offering. Choose a different title.'
  )
})

it('rejects an existing exam title for the selected offering before submitting', async () => {
  renderPage()

  await screen.findByRole('heading', { name: 'Create New Exam' })
  fireEvent.change(screen.getByLabelText(/Course Offering/), {
    target: { value: '32' },
  })
  fireEvent.change(screen.getByLabelText(/Exam Title/), {
    target: { value: ' feature 11 demo exam ' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Create Draft and Build' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'An exam named "feature 11 demo exam" already exists for this course offering. Choose a different title.'
  )
  expect(createExam).not.toHaveBeenCalled()
})

it('requires an exam title before creating', async () => {
  renderPage()

  await screen.findByRole('heading', { name: 'Create New Exam' })
  fireEvent.click(screen.getByRole('button', { name: 'Create Draft and Build' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Exam title is required.')
  expect(createExam).not.toHaveBeenCalled()
})


it('snaps exam dates before tomorrow to the minimum allowed date', async () => {
  renderPage()

  await screen.findByRole('heading', { name: 'Create New Exam' })

  const dateInput = screen.getByLabelText(/Exam Date/)
  const minimumDate = dateInput.getAttribute('min')

  fireEvent.change(dateInput, {
    target: { value: '2026-07-01' },
  })

  expect(await screen.findByRole('alert')).toHaveTextContent('Exam date must be tomorrow or later.')
  expect(dateInput).toHaveValue(minimumDate)
})

it('shows a Courses > Offering > Exam > Edit breadcrumb in edit mode', async () => {
  renderPage('/exams/36/edit')

  await screen.findByRole('heading', { name: 'Edit Exam Metadata' })

  expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
  expect(screen.getByRole('link', { name: 'Summer 2026 · Section 002' })).toHaveAttribute(
    'href',
    '/courses/7?offering=32'
  )
  expect(screen.getByRole('link', { name: 'Feature 11 Demo Exam' })).toHaveAttribute(
    'href',
    '/exams/36'
  )
  expect(screen.getByText('Edit', { selector: 'span' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Back to Exams' })).not.toBeInTheDocument()
})

it('edits existing exam metadata and stays in the edit workflow', async () => {
  renderPage('/exams/36/edit')

  expect(await screen.findByRole('heading', { name: 'Edit Exam Metadata' })).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText(/Exam Title/), {
    target: { value: 'Updated Metadata Exam' },
  })
  fireEvent.change(screen.getByLabelText(/Exam Date/), {
    target: { value: '2026-07-20' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Save Metadata' }))

  await waitFor(() => {
    expect(updateExam).toHaveBeenCalledWith('36', expect.objectContaining({
      exam_title: 'Updated Metadata Exam',
      exam_date: '2026-07-20',
    }))
    expect(updateExam.mock.calls[0][1]).not.toHaveProperty('offering_id')
  })

  expect(createExam).not.toHaveBeenCalled()
  expect(await screen.findByText('Exam metadata saved.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Edit Exam Metadata' })).toBeInTheDocument()
})

it('keeps wizard navigation available while editing metadata', async () => {
  renderPage('/exams/36/edit')

  expect(await screen.findByRole('button', { name: /Exam Details/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Select Questions/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Order and Finalize/ })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: /Order and Finalize/ }))

  expect(await screen.findByRole('heading', { name: 'Builder opened' })).toBeInTheDocument()
})

it('shows backend validation message when exam update fails', async () => {
  updateExam.mockRejectedValue({
    response: {
      data: {
        detail: 'An exam with this title already exists for this offering.',
      },
    },
  })

  renderPage('/exams/36/edit')

  expect(await screen.findByRole('heading', { name: 'Edit Exam Metadata' })).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText(/Exam Title/), {
    target: { value: 'Archived Exam' },
  })
  fireEvent.change(screen.getByLabelText(/Exam Date/), {
    target: { value: '2026-07-20' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Save Metadata' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('An exam with this title already exists for this offering.')
})


it('requires a selected offering before creating', async () => {
  renderPage()

  await screen.findByRole('heading', { name: 'Create New Exam' })

  fireEvent.change(screen.getByLabelText(/Exam Title/), {
    target: { value: 'Offering Required Exam' },
  })
  fireEvent.change(screen.getByLabelText(/Course Offering/), {
    target: { value: '' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Create Draft and Build' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Course offering is required.')
  expect(createExam).not.toHaveBeenCalled()
})


it('locks offering while editing existing metadata', async () => {
  renderPage('/exams/36/edit')

  expect(await screen.findByRole('heading', { name: 'Edit Exam Metadata' })).toBeInTheDocument()
  expect(screen.getByLabelText(/Course Offering/)).toBeDisabled()
  expect(screen.getByText('Offering cannot be changed after exam creation.')).toBeInTheDocument()
})
