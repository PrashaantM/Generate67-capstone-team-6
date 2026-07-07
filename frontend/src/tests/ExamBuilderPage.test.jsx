import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { it, expect, beforeEach, vi } from 'vitest'

vi.mock('../api/client', () => ({
  fetchAvailableExamQuestions: vi.fn(),
  fetchExamQuestions: vi.fn(),
  bulkAttachExamQuestions: vi.fn(),
  deleteExamQuestion: vi.fn(),
  reorderExamQuestions: vi.fn(),
  updateExam: vi.fn(),
  updateExamQuestion: vi.fn(),
  fetchExamConstructionConfig: vi.fn(),
  saveExamConstructionConfig: vi.fn(),
}))

import {
  bulkAttachExamQuestions,
  deleteExamQuestion,
  fetchAvailableExamQuestions,
  fetchExamQuestions,
  reorderExamQuestions,
  updateExam,
  updateExamQuestion,
  fetchExamConstructionConfig,
  saveExamConstructionConfig,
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

async function openConfigStep () {
  fireEvent.click(
    await screen.findByRole('button', { name: /Configure Exam/ })
  )
}

async function openReviewStep () {
  fireEvent.click(
    await screen.findByRole('button', { name: /Order, Marks & Mandatory/ })
  )
}

const attachedQuestion = {
  exam_question_id: 10,
  exam_id: 5,
  question_id: 7,
  question_number: 1,
  marks: 2,
  is_mandatory: false,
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
  is_mandatory: true,
  question_text: 'Second existing question',
  difficulty: 'medium',
  topic: 'recursion',
  learning_outcome: 'Review recursion',
  status: 'active',
  bank_id: 3,
  bank_name: 'COSC 121 Midterm Bank',
}

beforeEach(() => {
  vi.unstubAllGlobals()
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
  fetchExamConstructionConfig.mockResolvedValue({
    data: {
      exam_id: 5,
      number_of_versions: 2,
      questions_per_exam: 10,
      shuffle_questions: true,
      shuffle_answers: true,
      difficulty_distribution: {
        easy: 3,
        medium: 5,
        hard: 2,
      },
      updated_at: '2026-07-05T10:00:00',
    },
  })
  saveExamConstructionConfig.mockResolvedValue({
    data: {
      exam_id: 5,
      number_of_versions: 3,
      questions_per_exam: 12,
      shuffle_questions: true,
      shuffle_answers: false,
      difficulty_distribution: {
        easy: 4,
        medium: 6,
        hard: 2,
      },
      updated_at: '2026-07-05T10:00:00',
    },
  })
  bulkAttachExamQuestions.mockResolvedValue({
    data: [
      {
        exam_question_id: 12,
        exam_id: 5,
        question_id: 12,
        question_number: 2,
        marks: 1,
        is_mandatory: false,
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
  updateExam.mockResolvedValue({ data: { total_marks: 2 } })
  deleteExamQuestion.mockResolvedValue({ data: null })
  updateExamQuestion.mockImplementation((examId, examQuestionId, payload) =>
    Promise.resolve({
      data: {
        ...attachedQuestion,
        exam_question_id: examQuestionId,
        marks: payload.marks,
        is_mandatory: payload.is_mandatory,
      },
    })
  )
})

it('loads available and attached exam questions', async () => {
  renderBuilder()

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()

  await openReviewStep()
  expect(screen.getByText('Existing question')).toBeInTheDocument()

  expect(fetchAvailableExamQuestions).toHaveBeenCalledWith('5')
  expect(fetchExamQuestions).toHaveBeenCalledWith('5')
  expect(fetchExamConstructionConfig).toHaveBeenCalledWith('5')
})

it('loads saved construction config fields', async () => {
  renderBuilder()
  await openConfigStep()

  expect(screen.getByLabelText('Number of Versions')).toHaveValue(2)
  expect(screen.getByLabelText('Questions per Exam')).toHaveValue(10)
  expect(screen.getByLabelText('Easy')).toHaveValue(3)
  expect(screen.getByLabelText('Medium')).toHaveValue(5)
  expect(screen.getByLabelText('Hard')).toHaveValue(2)
  expect(screen.getByLabelText('Shuffle questions')).toBeChecked()
  expect(screen.getByLabelText('Shuffle answers')).toBeChecked()
})

it('saves construction config fields', async () => {
  renderBuilder()
  await openConfigStep()

  fireEvent.change(screen.getByLabelText('Number of Versions'), {
    target: { value: '3' },
  })
  fireEvent.change(screen.getByLabelText('Questions per Exam'), {
    target: { value: '12' },
  })
  fireEvent.change(screen.getByLabelText('Easy'), {
    target: { value: '4' },
  })
  fireEvent.change(screen.getByLabelText('Medium'), {
    target: { value: '6' },
  })
  fireEvent.change(screen.getByLabelText('Hard'), {
    target: { value: '2' },
  })
  fireEvent.click(screen.getByLabelText('Shuffle answers'))

  fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }))

  await waitFor(() => {
    expect(saveExamConstructionConfig).toHaveBeenCalledWith('5', {
      number_of_versions: 3,
      questions_per_exam: 12,
      shuffle_questions: true,
      shuffle_answers: false,
      difficulty_distribution: {
        easy: 4,
        medium: 6,
        hard: 2,
      },
    })
  })

  expect(await screen.findByText('Exam construction settings saved.')).toBeInTheDocument()
})

it('does not save invalid construction config values', async () => {
  renderBuilder()
  await openConfigStep()

  fireEvent.change(screen.getByLabelText('Number of Versions'), {
    target: { value: '30' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Number of versions must be between 1 and 26.'
  )
  expect(saveExamConstructionConfig).not.toHaveBeenCalled()
})

it('does not save when difficulty total exceeds questions per exam', async () => {
  renderBuilder()
  await openConfigStep()

  fireEvent.change(screen.getByLabelText('Questions per Exam'), {
    target: { value: '5' },
  })

  fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Difficulty distribution total cannot exceed questions per exam.'
  )
  expect(saveExamConstructionConfig).not.toHaveBeenCalled()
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
          is_mandatory: false,
        },
      ],
    })
  })

  expect(await screen.findByText('Selected questions added to the exam draft.')).toBeInTheDocument()
})

it('saves updated marks for the draft', async () => {
  renderBuilder()
  await openReviewStep()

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

  expect(updateExamQuestion).toHaveBeenCalledWith('5', 10, {
    marks: 4,
    is_mandatory: false,
  })
  expect(updateExam).toHaveBeenCalledWith('5', {
    total_marks: 4,
  })
  expect(await screen.findByText('Exam draft saved.')).toBeInTheDocument()
})

it('saves mandatory status changes for the draft', async () => {
  renderBuilder()
  await openReviewStep()

  const mandatoryInput = await screen.findByLabelText('Mandatory for Existing question')
  fireEvent.click(mandatoryInput)

  fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }))

  await waitFor(() => {
    expect(updateExamQuestion).toHaveBeenCalledWith('5', 10, {
      marks: 2,
      is_mandatory: true,
    })
  })
})

it('saves dirty review edits before returning to question selection', async () => {
  renderBuilder()
  await openReviewStep()

  const marksInput = await screen.findByLabelText('Marks for Existing question')
  fireEvent.change(marksInput, { target: { value: '4' } })

  fireEvent.click(screen.getByRole('button', { name: /Select Questions/i }))

  await waitFor(() => {
    expect(updateExamQuestion).toHaveBeenCalledWith('5', 10, {
      marks: 4,
      is_mandatory: false,
    })
  })

  const checkbox = await screen.findByRole('checkbox', {
    name: /What is a loop?/,
  })

  fireEvent.click(checkbox)
  fireEvent.click(screen.getByRole('button', { name: 'Add selected (1)' }))

  expect(await screen.findByText('Selected questions added to the exam draft.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save Settings' })).toBeDisabled()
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
        is_mandatory: payload.is_mandatory,
      },
    })
  )

  renderBuilder()
  await openReviewStep()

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

it('removes an attached question from the draft', async () => {
  vi.stubGlobal('confirm', vi.fn(() => true))
  renderBuilder()
  await openReviewStep()

  await screen.findByText(/Existing question/)
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

  await waitFor(() => {
    expect(deleteExamQuestion).toHaveBeenCalledWith('5', 10)
  })

  expect(await screen.findByText('Question removed from the exam draft.')).toBeInTheDocument()
})

it('warns before removing a question when unsaved draft edits would be lost', async () => {
  fetchExamQuestions.mockResolvedValueOnce({
    data: [attachedQuestion, secondAttachedQuestion],
  })

  const confirmMock = vi.fn(() => false)
  vi.stubGlobal('confirm', confirmMock)

  renderBuilder()
  await openReviewStep()

  const marksInput = await screen.findByLabelText('Marks for Existing question')
  fireEvent.change(marksInput, { target: { value: '4' } })

  const secondQuestion = await screen.findByText(/Second existing question/)
  const secondQuestionRow = secondQuestion.closest('li')

  fireEvent.click(
    within(secondQuestionRow).getByRole('button', { name: 'Remove' })
  )

  expect(confirmMock).toHaveBeenCalledWith(
    'Remove this question from the exam draft? This will discard unsaved order, marks, and mandatory changes.'
  )
  expect(deleteExamQuestion).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Save Draft' })).not.toBeDisabled()
  expect(screen.getByLabelText('Marks for Existing question')).toHaveValue(4)
})

it('does not save when marks are invalid', async () => {
  renderBuilder()
  await openReviewStep()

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

  const availableRegion = screen.getByRole('region', {
    name: 'Available Questions',
  })

  expect(
    within(availableRegion).queryByRole('checkbox', { name: /Existing question/ })
  ).not.toBeInTheDocument()

  await openReviewStep()
  expect(screen.getByText('Existing question')).toBeInTheDocument()
})

it('shows invalid exam id message', async () => {
  renderBuilder('/exams/not-a-number/build')

  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid exam ID.')
})
