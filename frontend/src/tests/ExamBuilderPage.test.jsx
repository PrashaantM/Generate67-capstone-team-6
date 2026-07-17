import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { it, expect, beforeEach, vi } from 'vitest'

vi.mock('../api/client', () => ({
  fetchAvailableExamQuestions: vi.fn(),
  fetchExamQuestions: vi.fn(),
  fetchExamById: vi.fn(),
  fetchExamConstructionConfig: vi.fn(),
  fetchExamParameterHistory: vi.fn(),
  fetchExamPresets: vi.fn(),
  patchExamConstructionConfig: vi.fn(),
  createExamPreset: vi.fn(),
  deleteExamPreset: vi.fn(),
  applyExamPreset: vi.fn(),
  generateExamRandomizationSeed: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
  bulkAttachExamQuestions: vi.fn(),
  deleteExamQuestion: vi.fn(),
  reorderExamQuestions: vi.fn(),
  updateExam: vi.fn(),
  updateExamQuestion: vi.fn(),
}))

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

vi.mock('../api/variants', () => ({
  fetchVariants: vi.fn(() => Promise.resolve([])),
  generateVariants: vi.fn(),
  fetchVariantDetail: vi.fn(),
  fetchVariantAnswerKey: vi.fn(),
}))

vi.mock('../components/exams/ExamAutoGenerationPanel', () => ({
  default: function MockExamAutoGenerationPanel ({ onConfigureParameters }) {
    return (
      <div>
        <p>Exam parameters need to be configured</p>
        <button
          type="button"
          onClick={onConfigureParameters}
        >
          Configure Exam Parameters
        </button>
      </div>
    )
  },
}))

import {
  bulkAttachExamQuestions,
  deleteExamQuestion,
  fetchAvailableExamQuestions,
  fetchExamById,
  fetchExamConstructionConfig,
  fetchExamParameterHistory,
  fetchExamPresets,
  fetchExamQuestions,
  reorderExamQuestions,
  updateExam,
  updateExamQuestion,
} from '../api/client'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import ExamBuilderPage from '../pages/ExamBuilderPage'

function renderBuilder(path = '/exams/5/build') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/exams/:examId/build" element={<ExamBuilderPage />} />
        <Route path="/courses" element={<h1>Courses list opened</h1>} />
        <Route path="/courses/:courseId" element={<h1>Course detail opened</h1>} />
        <Route path="/exams/:examId" element={<h1>Exam detail opened</h1>} />
      </Routes>
    </MemoryRouter>
  )
}

async function openReviewStep () {
  fireEvent.click(
    await screen.findByRole('button', { name: /Order and Finalize/ })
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
  answer_options: ['First answer', 'Second answer'],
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
      exam_title: 'Midterm Exam',
      exam_date: '2026-10-15',
      instructions: 'Answer all questions.',
      total_marks: 2,
      status: 'draft',
      course_id: 1,
      course_name: 'COSC 121',
      offering_section: '001',
      offering_term: 'Fall',
      offering_year: 2026,
    },
  })
  fetchCourses.mockResolvedValue({ data: [{ course_id: 1, course_code: 'COSC 121' }] })
  fetchCourseOfferings.mockResolvedValue({ data: [{ offering_id: 33, section: '001' }] })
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
})

it('loads available and attached exam questions', async () => {
  renderBuilder()

  expect(await screen.findByText('What is a loop?')).toBeInTheDocument()

  await openReviewStep()
  expect(screen.getByText('Existing question')).toBeInTheDocument()

  expect(fetchAvailableExamQuestions).toHaveBeenCalledWith('5')
  expect(fetchExamQuestions).toHaveBeenCalledWith('5')
})

it('renders a Courses > Offering > Exam > Build breadcrumb', async () => {
  renderBuilder()

  expect(await screen.findByRole('button', { name: 'Courses' })).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Fall 2026 · Section 001' })
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Midterm Exam' })).toBeInTheDocument()
  expect(screen.getByText('Build', { selector: 'span' })).toBeInTheDocument()
})

it('navigates to the exam detail page when the breadcrumb exam link is clicked', async () => {
  renderBuilder()

  fireEvent.click(await screen.findByRole('button', { name: 'Midterm Exam' }))

  expect(await screen.findByRole('heading', { name: 'Exam detail opened' })).toBeInTheDocument()
})

it('saves an unsaved draft before following a breadcrumb link away from the builder', async () => {
  renderBuilder()
  await openReviewStep()

  const marksInput = await screen.findByLabelText('Marks for Existing question')
  fireEvent.change(marksInput, { target: { value: '4' } })

  fireEvent.click(screen.getByRole('button', { name: 'Courses' }))

  await waitFor(() => {
    expect(updateExamQuestion).toHaveBeenCalledWith('5', 10, {
      marks: 4,
      is_mandatory: false,
    })
  })

  expect(await screen.findByRole('heading', { name: 'Courses list opened' })).toBeInTheDocument()
})

it('opens the requested review tab without leaving the builder workflow', async () => {
  renderBuilder('/exams/5/build?step=review')

  expect(await screen.findByRole('heading', { name: 'Finalization requirements' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Order and Finalize/ })).toBeInTheDocument()
})

it('opens exam parameter controls from the builder route', async () => {
  fetchExamConstructionConfig.mockResolvedValue({
    data: {
      number_of_versions: 1,
      questions_per_exam: 10,
      shuffle_strategy: 'both',
      randomization_seed: null,
      difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
    },
  })
  fetchExamParameterHistory.mockResolvedValue({ data: [] })
  fetchExamPresets.mockResolvedValue({ data: [] })

  renderBuilder()

  fireEvent.click(screen.getByRole('button', { name: 'Edit Exam Parameters' }))

  expect(await screen.findByRole('heading', { name: 'Exam Parameters' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Edit Parameters' }))
  expect(screen.getByLabelText('Questions per exam')).toHaveValue(10)
})

it('opens exam parameter controls from the auto-generation prerequisite action', async () => {
  fetchExamConstructionConfig.mockResolvedValue({
    data: {
      number_of_versions: 1,
      questions_per_exam: 10,
      shuffle_strategy: 'both',
      randomization_seed: null,
      difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
    },
  })
  fetchExamParameterHistory.mockResolvedValue({ data: [] })
  fetchExamPresets.mockResolvedValue({ data: [] })

  renderBuilder()

  fireEvent.click(await screen.findByRole('tab', { name: 'Auto-Generate' }))

  expect(
    screen.getByText('Exam parameters need to be configured')
  ).toBeInTheDocument()

  fireEvent.click(
    screen.getByRole('button', { name: 'Configure Exam Parameters' })
  )

  expect(
    await screen.findByRole('heading', { name: 'Exam Parameters' })
  ).toBeInTheDocument()
})

it('shows the preview and finalize action before variant generation for draft exams', async () => {
  renderBuilder()
  await openReviewStep()

  expect(screen.getByRole('button', { name: /Order and Finalize Draft/ })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Finalization requirements' })).toBeInTheDocument()
  expect(screen.getByText('Current status:', { exact: false })).toHaveTextContent('Current status: Draft')
  expect(screen.getByText('Select at least one question.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Exam Variants' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Preview & Finalize' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Open Exam Details to Finalize' })).not.toBeInTheDocument()
})

it('shows selection feedback when Finalize is opened without questions', async () => {
  fetchExamQuestions.mockResolvedValueOnce({ data: [] })

  renderBuilder()
  fireEvent.click(await screen.findByRole('button', { name: /Order and Finalize Draft/ }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Select questions first before finalizing this exam.'
  )
  expect(screen.getByRole('heading', { name: 'No questions attached' })).toBeInTheDocument()
  expect(screen.getByText('Complete requirements before finalizing.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Preview & Finalize' })).toBeDisabled()
})

it('blocks preview and finalization when the draft has no attached questions', async () => {
  vi.stubGlobal('confirm', vi.fn(() => true))

  renderBuilder()
  await openReviewStep()

  fetchExamQuestions.mockResolvedValueOnce({ data: [] })
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

  expect(await screen.findByRole('heading', { name: 'No questions attached' })).toBeInTheDocument()

  const previewButton = screen.getByRole('button', { name: 'Preview & Finalize' })
  expect(previewButton).toBeDisabled()

  fireEvent.click(previewButton)

  expect(screen.queryByRole('button', { name: 'Finalize Exam' })).not.toBeInTheDocument()
  expect(updateExam).not.toHaveBeenCalledWith('5', { status: 'finalized' })
})

it('previews the saved exam and requires acknowledgement before finalizing', async () => {
  updateExam.mockResolvedValueOnce({
    data: {
      exam_id: 5,
      offering_id: 33,
      exam_title: 'Midterm Exam',
      total_marks: 2,
      status: 'finalized',
    },
  })

  renderBuilder()
  await openReviewStep()

  fireEvent.click(screen.getByRole('button', { name: 'Preview & Finalize' }))

  expect(await screen.findByRole('heading', { name: 'Midterm Exam' })).toBeInTheDocument()
  expect(screen.getByText('1 question')).toBeInTheDocument()
  expect(screen.getByText('2 / 2 total marks')).toBeInTheDocument()
  expect(screen.getByText('Answer all questions.')).toBeInTheDocument()
  expect(screen.getByText('First answer')).toBeInTheDocument()
  expect(screen.getByText('Second answer')).toBeInTheDocument()

  const finalizeButton = screen.getByRole('button', { name: 'Finalize Exam' })
  expect(finalizeButton).toBeDisabled()

  fireEvent.click(screen.getByRole('checkbox', {
    name: /I reviewed this exam and understand/i,
  }))
  expect(finalizeButton).not.toBeDisabled()

  fireEvent.click(finalizeButton)

  await waitFor(() => {
    expect(updateExam).toHaveBeenCalledWith('5', { status: 'finalized' })
  })
  expect(await screen.findByText(/Exam finalized\. Variant generation is now available/i)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
})

it('saves unsaved question changes without overwriting the target total', async () => {
  renderBuilder()
  await openReviewStep()

  fireEvent.change(screen.getByLabelText('Marks for Existing question'), {
    target: { value: '4' },
  })
  expect(screen.getByRole('button', { name: 'Preview & Finalize' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }))

  await waitFor(() => {
    expect(reorderExamQuestions).toHaveBeenCalled()
    expect(updateExamQuestion).toHaveBeenCalledWith('5', 10, {
      marks: 4,
      is_mandatory: false,
    })
  })
  expect(screen.queryByRole('heading', { name: 'Midterm Exam' })).not.toBeInTheDocument()
  expect(screen.getByText('Match assigned marks to the Exam Details target (2).')).toBeInTheDocument()
  expect(updateExam).not.toHaveBeenCalledWith('5', { total_marks: 4 })
})

it('returns from the final preview without changing exam status', async () => {
  renderBuilder()
  await openReviewStep()

  fireEvent.click(screen.getByRole('button', { name: 'Preview & Finalize' }))
  expect(await screen.findByRole('heading', { name: 'Midterm Exam' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Back to Editing' }))

  expect(screen.queryByRole('heading', { name: 'Midterm Exam' })).not.toBeInTheDocument()
  expect(screen.getByLabelText('Marks for Existing question')).not.toBeDisabled()
  expect(updateExam).not.toHaveBeenCalledWith('5', { status: 'finalized' })
})

it('keeps the preview open and shows the backend error when finalization fails', async () => {
  updateExam.mockRejectedValueOnce({
    response: { data: { detail: 'Exam cannot be finalized: add at least one question.' } },
  })

  renderBuilder()
  await openReviewStep()
  fireEvent.click(screen.getByRole('button', { name: 'Preview & Finalize' }))
  fireEvent.click(await screen.findByRole('checkbox', {
    name: /I reviewed this exam and understand/i,
  }))
  fireEvent.click(screen.getByRole('button', { name: 'Finalize Exam' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Exam cannot be finalized: add at least one question.'
  )
  expect(screen.getByRole('heading', { name: 'Midterm Exam' })).toBeInTheDocument()
})

it('shows variant generation controls in the builder for finalized exams', async () => {
  fetchExamById.mockResolvedValueOnce({
    data: { exam_id: 5, offering_id: 33, status: 'finalized' },
  })

  renderBuilder()
  await openReviewStep()

  expect(screen.getByRole('button', { name: /Order and Finalize Finalized/ })).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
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
  expect(updateExam).not.toHaveBeenCalledWith('5', { total_marks: 4 })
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
})

it('drags questions and saves the reordered draft', async () => {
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

  const firstQuestion = await screen.findByLabelText('Drag Existing question to reorder')
  const secondQuestion = screen.getByLabelText('Drag Second existing question to reorder')
  fireEvent.dragStart(secondQuestion)
  fireEvent.dragOver(firstQuestion)
  fireEvent.drop(firstQuestion)

  expect(screen.queryByRole('button', { name: 'Move up' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Move down' })).not.toBeInTheDocument()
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
