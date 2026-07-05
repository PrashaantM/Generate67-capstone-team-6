import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  createExam: vi.fn(),
  updateExam: vi.fn(),
}))

import {
  createExam,
  fetchExams,
  updateExam,
} from '../api/client'
import ExamListView from '../pages/ExamListView'

function renderPage () {
  return render(
    <MemoryRouter initialEntries={['/exams']}>
      <Routes>
        <Route path="/exams" element={<ExamListView />} />
        <Route path="/exams/:examId/build" element={<h1>Builder opened</h1>} />
      </Routes>
    </MemoryRouter>
  )
}

const exams = [
  {
    exam_id: 36,
    offering_id: 32,
    exam_title: 'Feature 11 Demo Exam',
    exam_date: '2026-07-05',
    total_marks: 0,
    status: 'draft',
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

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', vi.fn(() => true))
  fetchExams.mockResolvedValue({ data: exams })
  createExam.mockResolvedValue({
    data: {
      exam_id: 99,
      offering_id: 32,
      exam_title: 'Created Exam',
      exam_date: null,
      total_marks: 0,
      status: 'draft',
    },
  })
  updateExam.mockResolvedValue({ data: { ...exams[0], status: 'archived' } })
})

it('renders polished exam list with actions', async () => {
  renderPage()

  expect(await screen.findByText('Feature 11 Demo Exam')).toBeInTheDocument()
  expect(screen.getByText('Archived Exam')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Build Exam' })).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: 'Draft Only' })).toHaveLength(1)
})

it('opens builder from a draft exam row', async () => {
  renderPage()

  await screen.findByText('Feature 11 Demo Exam')
  fireEvent.click(screen.getAllByRole('button', { name: 'Build Exam' })[0])

  expect(await screen.findByRole('heading', { name: 'Builder opened' })).toBeInTheDocument()
})

it('creates a draft exam and navigates to builder', async () => {
  renderPage()

  await screen.findByText('Feature 11 Demo Exam')
  fireEvent.click(screen.getByRole('button', { name: '+ Create New Exam' }))
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Created Exam' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Create and Build' }))

  await waitFor(() => {
    expect(createExam).toHaveBeenCalledWith(
      expect.objectContaining({
        offering_id: 32,
        exam_title: 'Created Exam',
      })
    )
  })

  expect(await screen.findByRole('heading', { name: 'Builder opened' })).toBeInTheDocument()
})

it('archives an exam and reloads list', async () => {
  renderPage()

  await screen.findByText('Feature 11 Demo Exam')
  fireEvent.click(screen.getAllByRole('button', { name: 'Archive' })[0])

  await waitFor(() => {
    expect(updateExam).toHaveBeenCalledWith(36, { status: 'archived' })
  })
  expect(fetchExams).toHaveBeenCalledTimes(2)
})
