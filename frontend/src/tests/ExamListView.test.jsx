import React from 'react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ExamListView from '../pages/ExamListView'
import * as api from '../api/client'

const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => {
    const detail = error?.response?.data?.detail
    if (typeof detail === 'string' && detail.toLowerCase() !== 'not found') return detail
    return fallback
  }),
  updateExam: vi.fn(),
  duplicateExam: vi.fn(),
}))

const EXAM = {
  exam_id: 101,
  offering_id: 32,
  exam_title: 'Math Final',
  exam_date: '2026-12-15',
  total_marks: 100,
  status: 'draft',
  course_id: 5,
  course_name: 'Calculus',
  course_code: 'MATH 101',
  question_count: 3,
  banks: [{ bank_id: 1, bank_name: 'Midterm Bank' }],
}

const ARCHIVED_EXAM = {
  exam_id: 37,
  offering_id: 33,
  exam_title: 'Archived Exam',
  exam_date: '2026-10-15',
  total_marks: 100,
  status: 'archived',
  course_id: 6,
  course_name: 'Physics',
  course_code: 'PHYS 101',
  question_count: 0,
  banks: [],
}

function renderWithRouter (ui) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

describe('ExamListView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockNavigate.mockReset()
    api.fetchExams.mockResolvedValue({ data: [EXAM] })
    api.updateExam.mockResolvedValue({ data: { ...EXAM, status: 'archived' } })
    api.duplicateExam.mockResolvedValue({
      data: { ...EXAM, exam_id: 202, exam_title: 'Math Final (Copy)' },
    })
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('renders exam data successfully with the new columns', async () => {
    renderWithRouter(<ExamListView />)

    const examButton = await screen.findByRole('button', { name: 'Math Final' })
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
    expect(examButton).toBeInTheDocument()
    expect(screen.getByText('2026-12-15')).toBeInTheDocument()
    expect(screen.getByText('100')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Number of Questions/i })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Courses & Q-Banks/i })).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getAllByText('Calculus', { exact: false }).length).toBeGreaterThan(0)
    expect(screen.getByText('Midterm Bank')).toBeInTheDocument()
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0)
    expect(screen.getByTestId('exam-table')).toBeInTheDocument()
  })

  it('filters exams by course', async () => {
    api.fetchExams.mockResolvedValue({ data: [EXAM, ARCHIVED_EXAM] })
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    expect(screen.getByText('Archived Exam')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by course' }), {
      target: { value: String(EXAM.course_id) },
    })

    expect(screen.getByText('Math Final')).toBeInTheDocument()
    expect(screen.queryByText('Archived Exam')).not.toBeInTheDocument()
  })

  it('renders total marks as 0 instead of N/A', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{ ...EXAM, exam_id: 105, exam_title: 'History Quiz', total_marks: 0 }],
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('History Quiz')
    expect(screen.getByText('0')).toBeInTheDocument()
  })

  it('collapses and expands the Exams table like the roster panel', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    const toggle = screen.getByRole('button', { name: /Exams \(1\)/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('exam-table')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(screen.getByTestId('exam-table')).toBeInTheDocument()
  })

  it('renders empty state when API returns no exams', async () => {
    api.fetchExams.mockResolvedValue({ data: [] })

    renderWithRouter(<ExamListView />)

    expect(await screen.findByText(/No exams found/i)).toBeInTheDocument()
    expect(screen.queryByTestId('exam-table')).not.toBeInTheDocument()
  })

  it('opens the create exam flow', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    fireEvent.click(screen.getByRole('button', { name: '+ Create New Exam' }))

    expect(mockNavigate).toHaveBeenCalledWith('/exams/new')
  })

  it('clicking anywhere on the exam row cell navigates to Exam Details', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    fireEvent.click(screen.getByRole('button', { name: 'Math Final' }))

    expect(mockNavigate).toHaveBeenCalledWith('/exams/101')
  })

  it('shows Duplicate, Finalize, and Archive actions for a draft exam', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalize' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload Results' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'View Analytics' })).not.toBeInTheDocument()
  })

  it('shows Duplicate, Upload Results, and Archive actions for a finalized exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'finalized' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload Results' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Finalize' })).not.toBeInTheDocument()
  })

  it('shows Duplicate and View Analytics actions once analytics are available', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'results_uploaded' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View Analytics' })).toBeInTheDocument()
    expect(screen.getAllByText('Analytics Available').length).toBeGreaterThan(0)
  })

  it('hides the Archive action for already archived exams', async () => {
    api.fetchExams.mockResolvedValue({ data: [ARCHIVED_EXAM] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Archived Exam')

    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
  })

  it('duplicates an exam and navigates to its Exam Details page', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

    await waitFor(() => {
      expect(api.duplicateExam).toHaveBeenCalledWith(101)
    })
    expect(mockNavigate).toHaveBeenCalledWith('/exams/202')
  })

  it('shows actionable feedback when duplication fails', async () => {
    api.duplicateExam.mockRejectedValue({
      response: { status: 404, data: { detail: 'Not Found' } },
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to duplicate this exam. It may have been deleted or you may no longer have access.'
    )
  })

  it('finalizes a draft exam', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Finalize' }))

    await waitFor(() => {
      expect(api.updateExam).toHaveBeenCalledWith(101, { status: 'finalized' })
    })
  })

  it('archives an exam and refreshes the list', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))

    await waitFor(() => {
      expect(api.updateExam).toHaveBeenCalledWith(101, { status: 'archived' })
    })
    expect(window.confirm).toHaveBeenCalledOnce()
    expect(api.fetchExams).toHaveBeenCalledTimes(2)
  })

  it('does not archive when confirmation is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))

    expect(api.updateExam).not.toHaveBeenCalled()
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
  })

  it('opens results upload from a finalized exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'finalized' }] })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Upload Results' }))

    expect(mockNavigate).toHaveBeenCalledWith(
      '/exams/101/results/upload',
      { state: { examTitle: 'Math Final', uploadOrigin: 'exam-list' } }
    )
  })

  it('navigates to analytics once results are available', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'results_uploaded' }] })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'View Analytics' }))

    expect(mockNavigate).toHaveBeenCalledWith('/exams/101/analysis')
  })

  it('displays an error message if the API call fails', async () => {
    api.fetchExams.mockRejectedValue(new Error('Network Error'))

    renderWithRouter(<ExamListView />)

    const errorMsg = await screen.findByText('Unable to load exams. Refresh the page and try again.')
    expect(errorMsg).toBeInTheDocument()
  })
})
