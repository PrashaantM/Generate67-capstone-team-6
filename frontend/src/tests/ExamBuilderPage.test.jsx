import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { it, expect, beforeEach, vi } from 'vitest'

vi.mock('../api/client', () => ({
  fetchAvailableExamQuestions: vi.fn(),
  fetchExamQuestions: vi.fn(),
  fetchExamById: vi.fn(),
  bulkAttachExamQuestions: vi.fn(),
  deleteExamQuestion: vi.fn(),
  reorderExamQuestions: vi.fn(),
  updateExam: vi.fn(),
  updateExamQuestion: vi.fn(),
  autoGenerateExamQuestions: vi.fn(),
  fetchExamConstructionConfig: vi.fn(),
  fetchExamQuestionPools: vi.fn(),
  fetchPoolAvailability: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
  linkExamQuestionPool: vi.fn(),
  previewExamSelection: vi.fn(),
  saveExamConstructionConfig: vi.fn(),
  unlinkExamQuestionPool: vi.fn(),
  fetchQuestions: vi.fn(),
  fetchVariants: vi.fn(),
  downloadExport: vi.fn(),
}))

vi.mock('../api/exams', () => ({
  fetchExam: vi.fn(),
  finalizeExam: vi.fn(),
}))

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
}))

vi.mock('../api/variants', () => ({
  fetchVariants: vi.fn(),
  generateVariants: vi.fn(),
  fetchVariantDetail: vi.fn(),
  fetchVariantAnswerKey: vi.fn(),
  formatVariantDisplayLabel: vi.fn(variant => `Version ${variant?.version_number ?? ''}`),
}))

import {
  bulkAttachExamQuestions,
  deleteExamQuestion,
  downloadExport,
  fetchAvailableExamQuestions,
  fetchExamById,
  fetchExamQuestions,
  fetchExamConstructionConfig,
  fetchExamQuestionPools,
  fetchPoolAvailability,
  fetchQuestions,
  fetchVariants as fetchVariantsFromClient,
  reorderExamQuestions,
  updateExam,
  updateExamQuestion,
} from '../api/client'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import { fetchQuestionBanks } from '../api/question_bank'
import { fetchVariants } from '../api/variants'
import { finalizeExam } from '../api/exams'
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
  fetchExamById.mockResolvedValue({
    data: {
      exam_id: 5,
      offering_id: 33,
      exam_title: 'Midterm Draft',
      exam_date: '',
      instructions: '',
      status: 'draft',
    },
  })
  fetchVariants.mockResolvedValue([])
  fetchQuestions.mockResolvedValue({
    data: [
      {
        question_id: 7,
        bank_id: 3,
        question_text: 'Existing question',
        answer_options: [
          { answer_option_id: 1, option_text: 'Option A', default_label: 'A', is_correct: false },
          { answer_option_id: 2, option_text: 'Option B', default_label: 'B', is_correct: true },
        ],
      },
    ],
  })
  fetchCourses.mockResolvedValue({ data: [{ course_id: 1, course_code: 'COSC 121' }] })
  fetchCourseOfferings.mockResolvedValue({ data: [{ offering_id: 33, section: '001' }] })
  fetchVariantsFromClient.mockResolvedValue({ data: [] })
  downloadExport.mockResolvedValue(undefined)
  finalizeExam.mockResolvedValue({ exam_id: 5, status: 'finalized' })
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
  fetchExamConstructionConfig.mockRejectedValue({ response: { status: 404 } })
  fetchExamQuestionPools.mockResolvedValue({ data: [] })
  fetchQuestionBanks.mockResolvedValue({ data: [] })
  fetchPoolAvailability.mockResolvedValue({
    data: {
      available_by_difficulty: { easy: 0, medium: 0, hard: 0 },
      required_by_difficulty: { easy: 3, medium: 5, hard: 2 },
      is_valid: false,
      warnings: [],
      errors: [],
    },
  })
})

it('loads available and attached exam questions', async () => {
  renderBuilder()

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()
  expect(screen.getByText('Existing question')).toBeInTheDocument()

  expect(fetchAvailableExamQuestions).toHaveBeenCalledWith('5')
  expect(fetchExamQuestions).toHaveBeenCalledWith('5')
})

it('loads course offerings in parallel when resolving the exam course', async () => {
  let resolveFirstCourse
  const firstCourseOfferings = new Promise(resolve => {
    resolveFirstCourse = resolve
  })

  fetchCourses.mockResolvedValueOnce({
    data: [
      { course_id: 1, course_code: 'COSC 121' },
      { course_id: 2, course_code: 'COSC 222' },
    ],
  })
  fetchCourseOfferings
    .mockReturnValueOnce(firstCourseOfferings)
    .mockResolvedValueOnce({ data: [{ offering_id: 33, section: '001' }] })

  renderBuilder()

  await waitFor(() => {
    expect(fetchCourseOfferings).toHaveBeenCalledTimes(2)
  })
  expect(fetchCourseOfferings).toHaveBeenNthCalledWith(1, 1)
  expect(fetchCourseOfferings).toHaveBeenNthCalledWith(2, 2)

  resolveFirstCourse({ data: [] })

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()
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
  await screen.findByText('Existing question')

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
  await screen.findByText('Existing question')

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

it('keeps the current exam summary editable while browsing and adding questions', async () => {
  renderBuilder()

  const marksInput = await screen.findByLabelText('Marks for Existing question')
  fireEvent.change(marksInput, { target: { value: '4' } })

  const checkbox = await screen.findByRole('checkbox', {
    name: /What is a loop?/,
  })

  fireEvent.click(checkbox)
  fireEvent.click(screen.getByRole('button', { name: 'Add selected (1)' }))

  expect(await screen.findByText('Selected questions added to the exam draft.')).toBeInTheDocument()
  expect(screen.getByLabelText('Marks for Existing question')).toHaveValue(4)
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
  await screen.findByText('Existing question')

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
  await screen.findByText('Existing question')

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

  expect(screen.getByText('Existing question')).toBeInTheDocument()
})

it('filters the available question browser by search text', async () => {
  renderBuilder()

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()
  expect(screen.getByText('What is recursion?')).toBeInTheDocument()

  const searchInput = screen.getByLabelText('Search')
  fireEvent.change(searchInput, { target: { value: 'recursion' } })

  expect(screen.queryByText('What is a loop?')).not.toBeInTheDocument()
  expect(screen.getByText('What is recursion?')).toBeInTheDocument()
})

it('filters the available question browser by difficulty', async () => {
  renderBuilder()

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()

  const difficultySelect = screen.getByLabelText('Difficulty')
  fireEvent.change(difficultySelect, { target: { value: 'medium' } })

  expect(screen.queryByText('What is a loop?')).not.toBeInTheDocument()
  expect(screen.getByText('What is recursion?')).toBeInTheDocument()
})

it('keeps the current exam summary visible when switching to auto-generate mode', async () => {
  renderBuilder()

  expect(await screen.findByText('Existing question')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('tab', { name: 'Auto-Generate' }))

  expect(await screen.findByText('Question Pools')).toBeInTheDocument()
  expect(screen.getByText('Existing question')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('tab', { name: 'Manual Selection' }))

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()
  expect(screen.getByText('Existing question')).toBeInTheDocument()
})

it('opens the settings drawer and saves edited exam details', async () => {
  renderBuilder()

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Settings' }))

  expect(await screen.findByRole('dialog', { name: 'Exam Settings' })).toBeInTheDocument()
  expect(screen.getByText('Versions & Shuffle')).toBeInTheDocument()
  expect(screen.getByText('Variants')).toBeInTheDocument()

  const titleInput = screen.getByLabelText('Exam Title')
  expect(titleInput).toHaveValue('Midterm Draft')

  fireEvent.change(titleInput, { target: { value: 'Updated Title' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save Details' }))

  await waitFor(() => {
    expect(updateExam).toHaveBeenCalledWith('5', {
      exam_title: 'Updated Title',
      exam_date: null,
      instructions: null,
    })
  })

  expect(await screen.findByText('Exam details saved.')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Close settings' }))
  expect(screen.queryByRole('dialog', { name: 'Exam Settings' })).not.toBeInTheDocument()
})

it('reviews the exam draft with answer options and warnings', async () => {
  renderBuilder()

  expect(await screen.findByText('Existing question')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('tab', { name: 'Review' }))

  expect(await screen.findByRole('heading', { name: 'Review Exam' })).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('no instructions set')

  expect(await screen.findByText('Option A')).toBeInTheDocument()
  expect(screen.queryByText('✓ Correct')).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('tab', { name: 'Instructor Preview' }))
  expect(await screen.findByText(/Correct/)).toBeInTheDocument()

  fireEvent.click(screen.getByRole('tab', { name: 'Answer Key Preview' }))
  expect(await screen.findByText('Q1')).toBeInTheDocument()
  expect(screen.getByText('B')).toBeInTheDocument()
})

it('finalizes the exam draft from the Generate mode', async () => {
  vi.stubGlobal('confirm', vi.fn(() => true))
  renderBuilder()

  expect(await screen.findByText('Existing question')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('tab', { name: 'Generate' }))

  expect(await screen.findByRole('button', { name: 'Finalize Exam' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Variants' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Export' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Finalize Exam' }))

  await waitFor(() => {
    expect(finalizeExam).toHaveBeenCalledWith('5')
  })

  await waitFor(() => {
    expect(screen.queryByRole('button', { name: 'Finalize Exam' })).not.toBeInTheDocument()
  })
})

it('shows invalid exam id message', async () => {
  renderBuilder('/exams/not-a-number/build')

  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid exam ID.')
})
