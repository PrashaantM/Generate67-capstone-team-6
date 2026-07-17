import React from 'react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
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
}

const ARCHIVED_EXAM = {
  exam_id: 37,
  offering_id: 33,
  exam_title: 'Archived Exam',
  exam_date: '2026-10-15',
  total_marks: 100,
  status: 'archived',
}

function renderWithRouter (ui) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

function renderPageWithRealRoutes () {
  return render(
    <MemoryRouter initialEntries={['/exams']}>
      <Routes>
        <Route path="/exams" element={<ExamListView />} />
        <Route path="/exams/:examId/build" element={<h1>Builder opened</h1>} />
        <Route path="/exams/:examId/edit" element={<h1>Edit metadata opened</h1>} />
      </Routes>
    </MemoryRouter>
  )
}

/** Open the actions dropdown for a given exam title. */
function openMenu (examTitle) {
  fireEvent.click(screen.getByRole('button', { name: `Actions for ${examTitle}` }))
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
    vi.stubGlobal('alert', vi.fn())
  })

  it('renders exam data successfully', async () => {
    renderWithRouter(<ExamListView />)

    const examTitle = await screen.findByRole('cell', { name: 'Math Final' })
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
    expect(examTitle).toBeInTheDocument()
    expect(screen.getByText('2026-12-15')).toBeInTheDocument()
    expect(screen.getByText('100')).toBeInTheDocument()
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0)
    expect(screen.getByTestId('exam-table')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: '#' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '1' })).toBeInTheDocument()
  })

  it('renders polished exam list with builder actions', async () => {
    api.fetchExams.mockResolvedValue({ data: [EXAM, ARCHIVED_EXAM] })

    renderPageWithRealRoutes()

    expect(await screen.findByText('Math Final')).toBeInTheDocument()
    expect(screen.getByText('Archived Exam')).toBeInTheDocument()

    // Draft exam dropdown contains Edit Exam
    openMenu('Math Final')
    expect(screen.getAllByRole('menuitem', { name: 'Edit Exam' })).toHaveLength(1)
    openMenu('Math Final') // close

    // Archived exam dropdown does NOT contain Edit Exam
    openMenu('Archived Exam')
    expect(screen.queryByRole('menuitem', { name: 'Edit Exam' })).not.toBeInTheDocument()
  })

  it('renders exam data successfully with N/A fallbacks', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{
        exam_id: 102,
        exam_title: 'Physics',
        exam_date: null,
        total_marks: null,
        status: 'draft',
      }],
    })

    renderWithRouter(<ExamListView />)

    await screen.findByText('Physics')
    expect(screen.getAllByText('N/A')).toHaveLength(2)
  })

  it('displays an error message if the API call fails', async () => {
    api.fetchExams.mockRejectedValue(new Error('Network Error'))

    renderWithRouter(<ExamListView />)

    const errorMsg = await screen.findByText('Unable to load exams. Refresh the page and try again.')
    expect(errorMsg).toBeInTheDocument()
  })

  it('renders empty state when API returns no exams', async () => {
    api.fetchExams.mockResolvedValue({ data: [] })

    renderWithRouter(<ExamListView />)

    expect(await screen.findByText(/No exams found/i)).toBeInTheDocument()
    expect(screen.queryByTestId('exam-table')).not.toBeInTheDocument()
  })

  it('renders multiple exams correctly', async () => {
    api.fetchExams.mockResolvedValue({
      data: [
        {
          exam_id: 1,
          exam_title: 'Chemistry Midterm',
          exam_date: '2026-11-20',
          total_marks: 80,
          status: 'published',
        },
        {
          exam_id: 104,
          exam_title: 'Biology Final',
          exam_date: '2026-12-10',
          total_marks: 90,
          status: 'finalized',
        },
      ],
    })

    renderWithRouter(<ExamListView />)

    expect(await screen.findByText('Chemistry Midterm')).toBeInTheDocument()
    expect(await screen.findByText('Biology Final')).toBeInTheDocument()
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
  })

  it('renders total marks as 0 instead of N/A', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{
        exam_id: 105,
        exam_title: 'History Quiz',
        exam_date: '2026-10-05',
        total_marks: 0,
        status: 'draft',
      }],
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('History Quiz')
    expect(screen.getByText('0')).toBeInTheDocument()
    expect(screen.queryByText('N/A')).not.toBeInTheDocument()
  })

  it('opens builder from a draft exam row', async () => {
    renderPageWithRealRoutes()

    await screen.findByText('Math Final')
    openMenu('Math Final')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit Exam' }))

    expect(mockNavigate).toHaveBeenCalledWith('/exams/101/build')
  })

  it('opens the create exam metadata flow', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    fireEvent.click(screen.getByRole('button', { name: '+ Create New Exam' }))

    expect(mockNavigate).toHaveBeenCalledWith('/exams/new')
  })

  it('navigates to edit when Edit Metadata is clicked', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit Metadata Math Final' }))

    expect(mockNavigate).toHaveBeenCalledWith('/exams/101/edit')
  })

  it('duplicates an exam and navigates to the new exam editor', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate Math Final' }))

    await waitFor(() => {
      expect(api.duplicateExam).toHaveBeenCalledWith(101)
    })
    expect(mockNavigate).toHaveBeenCalledWith('/exams/202/edit')
  })

  it('shows actionable feedback when duplication returns a generic not-found error', async () => {
    api.duplicateExam.mockRejectedValue({
      response: { status: 404, data: { detail: 'Not Found' } },
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate Math Final' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to duplicate this exam. It may have been deleted or you may no longer have access.'
    )
  })

  it('archives an exam and refreshes the list', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive Math Final' }))

    await waitFor(() => {
      expect(api.updateExam).toHaveBeenCalledWith(101, { status: 'archived' })
    })

    expect(window.confirm).toHaveBeenCalledOnce()
    expect(api.fetchExams).toHaveBeenCalledTimes(2)
    expect(window.alert).toHaveBeenCalledWith('Exam archived successfully.')
  })

  it('does not archive when confirmation is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive Math Final' }))

    expect(api.updateExam).not.toHaveBeenCalled()
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
  })

  it('hides Archive and Edit actions for already archived exams', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{ ...EXAM, status: 'archived' }],
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')

    expect(screen.queryByRole('menuitem', { name: 'Edit Metadata Math Final' })).not.toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Duplicate Math Final' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Archive Math Final' })).not.toBeInTheDocument()
  })

  it('opens results upload from a finalized exam with selected route context', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{
        ...EXAM,
        status: 'finalized',
        course_code: 'COSC 499',
        offering_section: '001',
        offering_term: 'Summer',
        offering_year: 2026,
      }],
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Upload Results for Math Final' })
    )

    expect(mockNavigate).toHaveBeenCalledWith(
      '/exams/101/results/upload',
      {
        state: {
          examTitle: 'Math Final',
          offering: 'COSC 499 · Section 001 · Summer 2026',
          uploadOrigin: 'exam-list',
        },
      }
    )
  })

  it('explains why results upload is unavailable for a draft exam', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')

    const unavailableAction = screen.getByRole('menuitem', {
      name: 'Upload Results unavailable for Math Final: finalize exam first',
    })

    expect(unavailableAction).toBeDisabled()
    expect(unavailableAction).toHaveTextContent(
      'Upload Results — Finalize exam first'
    )
  })

  it('does not expose results upload when exam access is unauthorized', async () => {
    api.fetchExams.mockRejectedValueOnce({
      response: {
        status: 403,
        data: { detail: 'You do not have access to these exams.' },
      },
    })

    renderWithRouter(<ExamListView />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You do not have access to these exams.'
    )
    expect(
      screen.queryByRole('menuitem', { name: /Upload Results/i })
    ).not.toBeInTheDocument()
  })

  it('shows View Exam Details for finalized exams and navigates to detail', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{ ...EXAM, status: 'finalized' }],
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Math Final' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'View exam details for Math Final' }))
    expect(mockNavigate).toHaveBeenCalledWith('/exams/101')
  })

  it('shows View Exam Details for draft exams and navigates to detail', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    openMenu('Math Final')
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'View exam details for Math Final' })
    )

    expect(mockNavigate).toHaveBeenCalledWith('/exams/101')
    expect(
      screen.queryByRole('menuitem', { name: 'Generate variants for Math Final' })
    ).not.toBeInTheDocument()
  })

})
