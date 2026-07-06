import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { it, expect, beforeEach, vi } from 'vitest'

vi.mock('../api/client', () => ({
  fetchAvailableExamQuestions: vi.fn(),
  fetchExamQuestions: vi.fn(),
  bulkAttachExamQuestions: vi.fn(),
}))

import {
  bulkAttachExamQuestions,
  fetchAvailableExamQuestions,
  fetchExamQuestions,
} from '../api/client'
import ExamBuilderPage from '../pages/ExamBuilderPage'

function renderBuilder(path = '/exams/5/build') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/exams/:examId/build" element={<ExamBuilderPage />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchAvailableExamQuestions.mockResolvedValue({
    data: [
      {
        question_id: 12,
        bank_id: 3,
        bank_name: 'COSC 121 Midterm Bank',
        question_text: 'What is a loop?',
        difficulty: 'easy',
        topic: 'loops',
        learning_outcome: 'Understand iteration',
        status: 'active',
        option_count: 4,
      },
      {
        question_id: 18,
        bank_id: 3,
        bank_name: 'COSC 121 Midterm Bank',
        question_text: 'What is recursion?',
        difficulty: 'medium',
        topic: 'recursion',
        learning_outcome: 'Understand recursion',
        status: 'active',
        option_count: 4,
      },
    ],
  })
  fetchExamQuestions.mockResolvedValue({
    data: [
      {
        exam_question_id: 10,
        exam_id: 5,
        question_id: 7,
        question_number: 1,
        marks: 2,
        question_text: 'Existing question',
        difficulty: 'easy',
        topic: 'basics',
        learning_outcome: 'Review basics',
        status: 'active',
        bank_id: 3,
        bank_name: 'COSC 121 Midterm Bank',
      },
    ],
  })
  bulkAttachExamQuestions.mockResolvedValue({
    data: [
      {
        exam_question_id: 11,
        exam_id: 5,
        question_id: 12,
        question_number: 2,
        marks: 1,
        question_text: 'What is a loop?',
        difficulty: 'easy',
        topic: 'loops',
        learning_outcome: 'Understand iteration',
        status: 'active',
        bank_id: 3,
        bank_name: 'COSC 121 Midterm Bank',
      },
    ],
  })
})

it('loads available and attached exam questions', async () => {
  renderBuilder()


  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()
  expect(screen.getByText('Existing question')).toBeInTheDocument()
  expect(fetchAvailableExamQuestions).toHaveBeenCalledWith('5')
  expect(fetchExamQuestions).toHaveBeenCalledWith('5')
})

it('bulk attaches selected questions with generated question number and default marks', async () => {
  renderBuilder()

  const checkbox = await screen.findByRole('checkbox', {
    name: /What is a loop?/,
  })

  fireEvent.click(checkbox)
  fireEvent.click(screen.getByRole('button', { name: 'Add selected (1)' }))

  await waitFor(() => {
    expect(bulkAttachExamQuestions).toHaveBeenCalledWith('5', {
      questions: [
        {
          question_id: 12,
          question_number: 2,
          marks: 1,
        },
      ],
    })
  })

  expect(await screen.findByText('Selected questions added to the exam draft.')).toBeInTheDocument()
})

it('shows invalid exam id message', async () => {
  renderBuilder('/exams/not-a-number/build')

  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid exam ID.')
})
