import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchExam } from '../api/exams'
import ExamDetailPage from '../pages/ExamDetailPage'

vi.mock('../api/exams', () => ({
  fetchExam: vi.fn(),
}))

vi.mock('../api/variants', () => ({
  fetchVariants: vi.fn(() => Promise.resolve([])),
  generateVariants: vi.fn(),
}))

vi.mock('../api/roster', () => ({
  fetchRoster: vi.fn(() => Promise.resolve([])),
}))

vi.mock('../api/variantAssignments', () => ({
  fetchVariantAssignments: vi.fn(() => Promise.resolve([])),
  upsertVariantAssignment: vi.fn(),
  deleteVariantAssignment: vi.fn(),
}))

const FINALIZED_EXAM = {
  exam_id: 5,
  offering_id: 1,
  created_by_user_id: 2,
  exam_title: 'Midterm A',
  exam_date: '2026-07-10',
  instructions: null,
  total_marks: 100,
  status: 'finalized',
  created_at: '2026-06-01T00:00:00Z',
  course_id: 3,
  course_name: 'Intro to CS',
  offering_section: 'A',
  offering_term: 'Fall',
  offering_year: 2026,
}

function SelectedResultsUpload() {
  const location = useLocation()

  return (
    <div>
      <p>Selected exam results upload</p>
      <p data-testid="selected-exam-title">{location.state?.examTitle}</p>
      <p data-testid="selected-offering">{location.state?.offering}</p>
      <p data-testid="upload-origin">{location.state?.uploadOrigin}</p>
    </div>
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/exams/5']}>
      <Routes>
        <Route path="/exams" element={<p>Exam management opened</p>} />
        <Route path="/exams/:examId" element={<ExamDetailPage />} />
        <Route path="/exams/:examId/build" element={<p>Exam builder finalization</p>} />
        <Route
          path="/exams/:examId/results/upload"
          element={<SelectedResultsUpload />}
        />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchExam.mockResolvedValue(FINALIZED_EXAM)
})

describe('ExamDetailPage', () => {
  it('renders exam detail header and variant panel', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Midterm A' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
    expect(screen.getByRole('link', { name: 'Fall 2026 · Section A' })).toHaveAttribute(
      'href',
      '/courses/3?offering=1'
    )
    expect(screen.getByText('Exam #5')).toBeInTheDocument()
    expect(screen.getByText(/^Finalized$/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
  })

  it('returns directly to Exam Management', async () => {
    renderPage()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Back to Exams' })
    )

    expect(await screen.findByText('Exam management opened')).toBeInTheDocument()
  })

  it('shows load error when exam fetch fails', async () => {
    fetchExam.mockRejectedValueOnce({
      response: { data: { detail: 'Exam not found' } },
    })
    renderPage()
    expect(await screen.findByText('Exam not found')).toBeInTheDocument()
  })

  it('opens results upload from a primary button with production offering context', async () => {
    renderPage()

    expect(
      screen.queryByRole('button', { name: 'Upload Results' })
    ).not.toBeInTheDocument()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Upload Results' })
    )

    expect(await screen.findByText('Selected exam results upload')).toBeInTheDocument()
    expect(screen.getByTestId('selected-exam-title')).toHaveTextContent('Midterm A')
    expect(screen.getByTestId('selected-offering')).toHaveTextContent(
      'Intro to CS · Section A · Fall 2026'
    )
    expect(screen.getByTestId('upload-origin')).toHaveTextContent(
      'exam-detail'
    )
  })

  it('explains that a draft exam must be finalized before results upload', async () => {
    fetchExam.mockResolvedValueOnce({ ...FINALIZED_EXAM, status: 'draft' })

    renderPage()

    expect(
      await screen.findByText(/Finalize this exam before uploading results/i)
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Upload Results' })
    ).not.toBeInTheDocument()
  })

  it('does not expose results upload when exam access is unauthorized', async () => {
    fetchExam.mockRejectedValueOnce({
      response: {
        status: 403,
        data: { detail: 'You do not have access to this exam.' },
      },
    })

    renderPage()

    expect(await screen.findByText('You do not have access to this exam.')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Upload Results' })
    ).not.toBeInTheDocument()
  })

  it('sends draft exams to the canonical builder finalization flow', async () => {
    fetchExam.mockResolvedValueOnce({ ...FINALIZED_EXAM, status: 'draft' })

    renderPage()

    const finalizeButton = await screen.findByRole('button', {
      name: 'Review & Finalize in Builder',
    })
    fireEvent.click(finalizeButton)

    expect(await screen.findByText('Exam builder finalization')).toBeInTheDocument()
  })
})
