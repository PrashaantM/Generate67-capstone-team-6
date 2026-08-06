import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  createExam: vi.fn(),
  fetchExams: vi.fn(() => Promise.resolve({ data: [] })),
  getBackendErrorMessage: vi.fn((error, fallback) => error?.response?.data?.detail || fallback),
}))

import { createExam, fetchExams } from '../api/client'
import NewExamPage from '../pages/NewExamPage'

function renderPage (locationState) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/exams/new', state: locationState }]}>
      <Routes>
        <Route path="/exams" element={<p>Exam management opened</p>} />
        <Route path="/exams/new" element={<NewExamPage />} />
        <Route path="/exams/:examId" element={<p>Exam detail opened</p>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('NewExamPage', () => {
  it('redirects to /exams when no offering was selected', async () => {
    renderPage(undefined)
    expect(await screen.findByText('Exam management opened')).toBeInTheDocument()
    expect(createExam).not.toHaveBeenCalled()
  })

  it('blocks save until a title is entered, and never calls the create API', async () => {
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101 · Winter Term 1 2026 · Section 001' })

    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Exam title is required.')).toBeInTheDocument()
    expect(createExam).not.toHaveBeenCalled()
  })

  it('creates the exam only on Save and navigates to the new exam', async () => {
    createExam.mockResolvedValue({ data: { exam_id: 42 } })
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101 · Winter Term 1 2026 · Section 001' })

    fireEvent.change(await screen.findByLabelText('Exam Title'), { target: { value: 'Midterm 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(createExam).toHaveBeenCalledWith({
        offering_id: 32,
        exam_title: 'Midterm 1',
        exam_date: null,
        instructions: null,
      })
    })
    expect(await screen.findByText('Exam detail opened')).toBeInTheDocument()
  })

  it('blocks a duplicate title in the same course offering', async () => {
    fetchExams.mockResolvedValueOnce({ data: [{ exam_id: 7, exam_title: ' Midterm 1 ' }] })
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })
    fireEvent.change(await screen.findByLabelText('Exam Title'), { target: { value: 'midterm 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('An exam with this title already exists for this course offering.')).toBeInTheDocument()
    expect(createExam).not.toHaveBeenCalled()
  })

  it('allows reuse of a title held only by an archived exam', async () => {
    fetchExams.mockResolvedValueOnce({
      data: [{ exam_id: 7, exam_title: 'Midterm 1', status: 'archived' }],
    })
    createExam.mockResolvedValue({ data: { exam_id: 42 } })
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })

    fireEvent.change(await screen.findByLabelText('Exam Title'), { target: { value: 'Midterm 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(createExam).toHaveBeenCalled())
    expect(await screen.findByText('Exam detail opened')).toBeInTheDocument()
  })

  it('surfaces a backend error and does not navigate away', async () => {
    createExam.mockRejectedValue({ response: { data: { detail: 'Course offering is archived' } } })
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })

    fireEvent.change(await screen.findByLabelText('Exam Title'), { target: { value: 'Midterm 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Course offering is archived')).toBeInTheDocument()
    expect(screen.queryByText('Exam detail opened')).not.toBeInTheDocument()
  })

  it('Cancel navigates back to /exams without calling the create API', async () => {
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })

    fireEvent.click(await screen.findByRole('button', { name: 'Discard Changes' }))

    expect(await screen.findByText('Exam management opened')).toBeInTheDocument()
    expect(createExam).not.toHaveBeenCalled()
  })

  it('shows a single Back to Course Details breadcrumb when arriving from the Course Details page', async () => {
    renderPage({ offeringId: 32, courseId: 5, offeringLabel: 'MATH 101 · Winter Term 1 2026 · Section 001' })

    expect(await screen.findByRole('link', { name: 'Back to Course Details' })).toHaveAttribute('href', '/?course=5')
    expect(screen.queryByRole('link', { name: 'Exams' })).not.toBeInTheDocument()
    expect(screen.queryByText('MATH 101 · Winter Term 1 2026 · Section 001')).not.toBeInTheDocument()
  })

  it('shows the Exams breadcrumb trail when arriving from the Exams page', async () => {
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101 · Winter Term 1 2026 · Section 001' })

    expect(await screen.findByRole('link', { name: 'Exams' })).toHaveAttribute('href', '/exams')
    expect(screen.getByRole('link', { name: 'MATH 101 · Winter Term 1 2026 · Section 001' })).toHaveAttribute('href', '/exams')
    expect(screen.queryByRole('link', { name: 'Back to Course Details' })).not.toBeInTheDocument()
  })
})
