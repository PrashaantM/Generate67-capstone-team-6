import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchExam, finalizeExam } from '../api/exams'
import ExamDetailPage from '../pages/ExamDetailPage'

vi.mock('../api/exams', () => ({
  fetchExam: vi.fn(),
  finalizeExam: vi.fn(),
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
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/exams/5']}>
      <Routes>
        <Route path="/exams/:examId" element={<ExamDetailPage />} />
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
    expect(screen.getByRole('button', { name: 'Back to Exams' })).toBeInTheDocument()
    expect(screen.getByText('Exam #5')).toBeInTheDocument()
    expect(screen.getByText(/finalized/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
  })

  it('shows load error when exam fetch fails', async () => {
    fetchExam.mockRejectedValueOnce({
      response: { data: { detail: 'Exam not found' } },
    })
    renderPage()
    expect(await screen.findByText('Exam not found')).toBeInTheDocument()
  })

  it('shows finalize action for draft exams and refreshes status', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    fetchExam.mockResolvedValueOnce({ ...FINALIZED_EXAM, status: 'draft' })
    finalizeExam.mockResolvedValueOnce({ ...FINALIZED_EXAM, status: 'finalized' })

    renderPage()

    const finalizeButton = await screen.findByRole('button', { name: 'Finalize Exam' })
    fireEvent.click(finalizeButton)

    expect(window.confirm).toHaveBeenCalledOnce()
    await waitFor(() => {
      expect(finalizeExam).toHaveBeenCalledWith('5')
    })
    expect(await screen.findByText(/finalized/i)).toBeInTheDocument()
  })

  it('does not finalize when confirmation is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))
    fetchExam.mockResolvedValueOnce({ ...FINALIZED_EXAM, status: 'draft' })

    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Finalize Exam' }))

    expect(window.confirm).toHaveBeenCalledOnce()
    expect(finalizeExam).not.toHaveBeenCalled()
  })
})
