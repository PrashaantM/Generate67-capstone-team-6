import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  updateExam: vi.fn(),
}))

import {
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
        <Route path="/exams/new" element={<h1>Create exam opened</h1>} />
        <Route path="/exams/:examId/edit" element={<h1>Edit metadata opened</h1>} />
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
  updateExam.mockResolvedValue({ data: { ...exams[0], status: 'archived' } })
})

it('renders polished exam list with actions', async () => {
  renderPage()

  expect(await screen.findByText('Feature 11 Demo Exam')).toBeInTheDocument()
  expect(screen.getByText('Archived Exam')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Edit Exam' })).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: 'Draft Only' })).toHaveLength(1)
})

it('opens builder from a draft exam row', async () => {
  renderPage()

  await screen.findByText('Feature 11 Demo Exam')
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit Exam' })[0])

  expect(await screen.findByRole('heading', { name: 'Builder opened' })).toBeInTheDocument()
})

it('opens create exam metadata page', async () => {
  renderPage()

  await screen.findByText('Feature 11 Demo Exam')
  fireEvent.click(screen.getByRole('button', { name: '+ Create New Exam' }))

  expect(await screen.findByRole('heading', { name: 'Create exam opened' })).toBeInTheDocument()
})

it('opens metadata editor from a draft exam row', async () => {
  renderPage()

  await screen.findByText('Feature 11 Demo Exam')
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit Metadata' })[0])

  expect(await screen.findByRole('heading', { name: 'Edit metadata opened' })).toBeInTheDocument()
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
