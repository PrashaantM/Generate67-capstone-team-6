import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  createExam: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => error?.response?.data?.detail || fallback),
  // Mirrors the real predicate, which client.test.js covers directly.
  isDuplicateExamTitleError: vi.fn((error) =>
    error?.response?.data?.detail === 'An exam with this title already exists for this Course Offering'),
}))

import { createExam } from '../api/client'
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

  it('flags disallowed characters as soon as they are typed, before Save is clicked', async () => {
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })
    const input = await screen.findByLabelText('Exam Title')

    fireEvent.change(input, { target: { value: 'Midterm ^&*() Exam' } })

    const description = document.getElementById(input.getAttribute('aria-describedby'))
    expect(description).toHaveTextContent('Remove these characters:')
    expect(description).toHaveTextContent('^')
    expect(description).toHaveTextContent('*')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText('Exam title is required.')).not.toBeInTheDocument()
    expect(createExam).not.toHaveBeenCalled()
  })

  it('clears the disallowed-character message as soon as the offending characters are removed', async () => {
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })
    const input = await screen.findByLabelText('Exam Title')

    fireEvent.change(input, { target: { value: 'Midterm ^&*() Exam' } })
    await screen.findByText('Remove these characters:')

    fireEvent.change(input, { target: { value: 'Midterm &() Exam' } })

    expect(screen.queryByText('Remove these characters:')).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('flags a bad first character while typing even though every character is individually allowed', async () => {
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })
    const input = await screen.findByLabelText('Exam Title')

    fireEvent.change(input, { target: { value: '(Draft) Midterm' } })

    expect(await screen.findByText('Start with a letter or number.')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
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

  it('surfaces the backend duplicate-title response on the title field itself', async () => {
    createExam.mockRejectedValue({
      response: { data: { detail: 'An exam with this title already exists for this Course Offering' } },
    })
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })
    const input = await screen.findByLabelText('Exam Title')
    fireEvent.change(input, { target: { value: 'midterm 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('An exam with this title already exists for this Course Offering')).toBeInTheDocument()
    expect(createExam).toHaveBeenCalledTimes(1)

    // Only the server can know the title is taken, but it is still the title
    // field's problem — it has to be announced as that field's description
    // rather than as a page-level banner.
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const description = document.getElementById(input.getAttribute('aria-describedby'))
    expect(description).toHaveTextContent('An exam with this title already exists for this Course Offering')
  })

  it('retires the duplicate-title message once the title is edited', async () => {
    createExam.mockRejectedValue({
      response: { data: { detail: 'An exam with this title already exists for this Course Offering' } },
    })
    renderPage({ offeringId: 32, offeringLabel: 'MATH 101' })
    const input = await screen.findByLabelText('Exam Title')
    fireEvent.change(input, { target: { value: 'midterm 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('An exam with this title already exists for this Course Offering')

    fireEvent.change(input, { target: { value: 'midterm 2' } })

    expect(screen.queryByText(/title already exists/i)).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('lets the backend decide whether an archived title can be reused', async () => {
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

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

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
