import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { it, expect, beforeEach, vi } from 'vitest'

vi.mock('../api/client', () => ({
  fetchAvailableExamQuestions: vi.fn(),
  fetchExamQuestions: vi.fn(),
  bulkAttachExamQuestions: vi.fn(),
  reorderExamQuestions: vi.fn(),
  updateExamQuestion: vi.fn(),
}))

import {
  bulkAttachExamQuestions,
  fetchAvailableExamQuestions,
  fetchExamQuestions,
  reorderExamQuestions,
  updateExamQuestion,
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

const attachedQuestion = {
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
}

const secondAttachedQuestion = {
  exam_question_id: 11,
  exam_id: 5,
  question_id: 8,
  question_number: 2,
  marks: 3,
  question_text: 'Second existing question',
  difficulty: 'medium',
  topic: 'recursion',
  learning_outcome: 'Review recursion',
  status: 'active',
  bank_id: 3,
  bank_name: 'COSC 121 Midterm Bank',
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
    data: [attachedQuestion],
  })
  bulkAttachExamQuestions.mockResolvedValue({
    data: [
      {
        exam_question_id: 12,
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
  reorderExamQuestions.mockResolvedValue({ data: [] })
  updateExamQuestion.mockImplementation((examId, examQuestionId, payload) =>
    Promise.resolve({
      data: {
        ...attachedQuestion,
        exam_question_id: examQuestionId,
        marks: payload.marks,
      },
    })
  )
})

it('loads available and attached exam questions', async () => {
  renderBuilder()

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()
  expect(screen.getByText(/Existing question/)).toBeInTheDocument()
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

it('saves updated marks for the draft', async () => {
  renderBuilder()

  const marksInput = await screen.findByLabelText('Marks for Existing question')
  fireEvent.change(marksInput, { target: { value: '4' } })

  fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }))

  await waitFor(() => {
    expect(reorderExamQuestions).toHaveBeenCalledWith('5', {
      questions: [
        {
          exam_question_id: 10,
          question_number: 1,
        },
      ],
    })
  })

  expect(updateExamQuestion).toHaveBeenCalledWith('5', 10, { marks: 4 })
  expect(await screen.findByText('Exam draft saved.')).toBeInTheDocument()
})

it('keeps unsaved draft changes dirty after attaching selected questions', async () => {
  renderBuilder()

  const marksInput = await screen.findByLabelText('Marks for Existing question')
  fireEvent.change(marksInput, { target: { value: '4' } })

  const checkbox = await screen.findByRole('checkbox', {
    name: /What is a loop?/,
  })

  fireEvent.click(checkbox)
  fireEvent.click(screen.getByRole('button', { name: 'Add selected (1)' }))

  expect(await screen.findByText('Selected questions added to the exam draft.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save Draft' })).not.toBeDisabled()
})

it('moves questions and saves reordered draft', async () => {
  fetchExamQuestions.mockResolvedValueOnce({
    data: [attachedQuestion, secondAttachedQuestion],
  })
  updateExamQuestion.mockImplementation((examId, examQuestionId, payload) =>
    Promise.resolve({
      data: {
        ...(examQuestionId === 10 ? attachedQuestion : secondAttachedQuestion),
        exam_question_id: examQuestionId,
        marks: payload.marks,
      },
    })
  )

  renderBuilder()

  const moveUpButtons = await screen.findAllByRole('button', { name: 'Move up' })
  fireEvent.click(moveUpButtons[1])
  fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }))

  await waitFor(() => {
    expect(reorderExamQuestions).toHaveBeenCalledWith('5', {
      questions: [
        {
          exam_question_id: 11,
          question_number: 1,
        },
        {
          exam_question_id: 10,
          question_number: 2,
        },
      ],
    })
  })
})

it('does not save when marks are invalid', async () => {
  renderBuilder()

  const marksInput = await screen.findByLabelText('Marks for Existing question')
  fireEvent.change(marksInput, { target: { value: '0' } })

  fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Marks must be greater than zero.'
  )
  expect(reorderExamQuestions).not.toHaveBeenCalled()
  expect(updateExamQuestion).not.toHaveBeenCalled()
})

it('does not show already attached questions in the available list', async () => {
  fetchAvailableExamQuestions.mockResolvedValueOnce({
    data: [
      {
        question_id: 7,
        bank_id: 3,
        bank_name: 'COSC 121 Midterm Bank',
        question_text: 'Existing question',
        difficulty: 'easy',
        topic: 'basics',
        learning_outcome: 'Review basics',
        status: 'active',
        option_count: 4,
      },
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
    ],
  })

  renderBuilder()

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: /Existing question/ })).not.toBeInTheDocument()
  expect(screen.getByText(/1. Existing question/)).toBeInTheDocument()
})

it('shows invalid exam id message', async () => {
  renderBuilder('/exams/not-a-number/build')

  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid exam ID.')
})
