import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ManualGradingPanel from '../components/exams/ManualGradingPanel'

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback)
}))

vi.mock('../api/grading', () => ({
  getGradingQueue: vi.fn(),
  claimGradingBatch: vi.fn(),
  confirmGradingBatch: vi.fn(),
  releaseGradingBatch: vi.fn(),
  recordRemainingAsZero: vi.fn(),
  searchGradingResponses: vi.fn(),
  regradeResponse: vi.fn(),
  getResponseGradeHistory: vi.fn()
}))

vi.mock('../utils/jwt', () => ({
  decodeJwtPayload: vi.fn(),
  getStoredToken: vi.fn(),
  storedTokenRole: vi.fn(() => 'instructor')
}))

const grading = await import('../api/grading')
const jwt = await import('../utils/jwt')

const SHORT_ANSWER_QUESTION = {
  exam_question_id: 55,
  question_number: 2,
  question_text: 'Explain photosynthesis.',
  question_type: 'short_answer',
  marks: 4,
  blank_keys: [],
  response_count: 3,
  graded_count: 1,
  awaiting_count: 2,
  claimed_count: 0,
  status: 'In progress',
  graders: []
}

function claimedSession (overrides = {}) {
  return {
    grading_session_id: 9,
    exam_id: 10,
    exam_question_id: 55,
    question_number: 2,
    question_text: 'Explain photosynthesis.',
    question_type: 'short_answer',
    marks: 4,
    blank_keys: [],
    accepted_answers: [{ blank_key: null, answers: ['photosynthesis'] }],
    scope: 'question',
    expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    remaining_count: 0,
    responses: [
      {
        student_question_response_id: 101,
        student_id: 1,
        student_number: 'S001',
        first_name: 'Asha',
        last_name: 'Patel',
        variant_label: '1',
        grading_status: 'pending',
        marks_awarded: 0,
        blanks: []
      },
      {
        student_question_response_id: 102,
        student_id: 2,
        student_number: 'S002',
        first_name: 'Noah',
        last_name: 'Lee',
        variant_label: '1',
        grading_status: 'pending',
        marks_awarded: 0,
        blanks: []
      }
    ],
    ...overrides
  }
}

function renderPanel () {
  return render(<ManualGradingPanel examId="10" onGraded={vi.fn()} />)
}

describe('ManualGradingPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    jwt.storedTokenRole.mockReturnValue('instructor')
    grading.getGradingQueue.mockResolvedValue({ exam_id: 10, questions: [SHORT_ANSWER_QUESTION] })
  })

  it('lists each hand-graded question with its progress', async () => {
    renderPanel()

    expect(await screen.findByText('Q2')).toBeInTheDocument()
    expect(screen.getByText('Short answer')).toBeInTheDocument()
    expect(screen.getByText('In progress')).toBeInTheDocument()
  })

  it('says so when the exam has nothing to grade by hand', async () => {
    grading.getGradingQueue.mockResolvedValue({ exam_id: 10, questions: [] })
    renderPanel()

    expect(
      await screen.findByText('No questions on this exam need manual grading.')
    ).toBeInTheDocument()
  })

  it('names the grader holding a reservation', async () => {
    grading.getGradingQueue.mockResolvedValue({
      exam_id: 10,
      questions: [{ ...SHORT_ANSWER_QUESTION, claimed_count: 1, graders: ['Sam Okafor'] }]
    })
    renderPanel()

    expect(await screen.findByText('Reserved by Sam Okafor')).toBeInTheDocument()
  })

  it('claims a whole question and shows a row per student', async () => {
    grading.claimGradingBatch.mockResolvedValue(claimedSession())
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))

    expect(grading.claimGradingBatch).toHaveBeenCalledWith('10', 55, {
      scope: 'question',
      batchSize: null
    })
    expect(await screen.findByText(/S001/)).toBeInTheDocument()
    expect(screen.getByText(/S002/)).toBeInTheDocument()
    expect(screen.getByText('Unanswered questions will receive 0 points.')).toBeInTheDocument()
  })

  it('sends only the responses a grader typed a mark for', async () => {
    /**
     * The omitted response is a deliberate zero, which the backend settles for
     * every reserved response. Sending an explicit zero would be equivalent;
     * not sending it is what keeps a grader from having to type one per blank
     * paper.
     */
    grading.claimGradingBatch.mockResolvedValue(claimedSession())
    grading.confirmGradingBatch.mockResolvedValue({
      exam_question_id: 55,
      graded_count: 3,
      awaiting_count: 0,
      is_fully_graded: true
    })
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))
    await userEvent.type(await screen.findByLabelText('Marks for S001'), '3')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm batch' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(grading.confirmGradingBatch).toHaveBeenCalled())
    const [, entries] = grading.confirmGradingBatch.mock.calls[0]
    expect(entries).toEqual([{ student_question_response_id: 101, marks: 3 }])
  })

  it('offers a marks box per blank for fill in the blank', async () => {
    grading.claimGradingBatch.mockResolvedValue(
      claimedSession({ question_type: 'cloze', blank_keys: ['a', 'b'] })
    )
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))

    expect(await screen.findByText('Blank (a)')).toBeInTheDocument()
    expect(screen.getByText('Blank (b)')).toBeInTheDocument()
    expect(screen.getByLabelText('Blank (a) marks for S001')).toBeInTheDocument()
  })

  it('sends per-blank marks when they are entered', async () => {
    grading.claimGradingBatch.mockResolvedValue(
      claimedSession({ question_type: 'cloze', blank_keys: ['a', 'b'] })
    )
    grading.confirmGradingBatch.mockResolvedValue({
      exam_question_id: 55,
      graded_count: 3,
      awaiting_count: 0,
      is_fully_graded: true
    })
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))
    await userEvent.type(await screen.findByLabelText('Blank (a) marks for S001'), '1')
    await userEvent.type(screen.getByLabelText('Blank (b) marks for S001'), '2')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm batch' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(grading.confirmGradingBatch).toHaveBeenCalled())
    const [, entries] = grading.confirmGradingBatch.mock.calls[0]
    expect(entries).toEqual([
      {
        student_question_response_id: 101,
        blanks: [
          { blank_key: 'a', marks: 1 },
          { blank_key: 'b', marks: 2 }
        ]
      }
    ])
  })

  it('offers the bulk zero action to an instructor only', async () => {
    renderPanel()
    expect(
      await screen.findByRole('button', { name: 'Record remaining as 0' })
    ).toBeInTheDocument()
  })

  it('hides the bulk zero action from a teaching assistant', async () => {
    jwt.storedTokenRole.mockReturnValue('ta')
    renderPanel()

    await screen.findByText('Q2')
    expect(
      screen.queryByRole('button', { name: 'Record remaining as 0' })
    ).not.toBeInTheDocument()
  })

  it('says so when a student search matches nothing', async () => {
    grading.searchGradingResponses.mockResolvedValue([])
    renderPanel()

    await userEvent.type(await screen.findByRole('searchbox'), 'S999{enter}')

    expect(
      await screen.findByText('No responses matched that student.')
    ).toBeInTheDocument()
  })

  it('reports a failed claim without losing the queue', async () => {
    grading.claimGradingBatch.mockRejectedValue(new Error('conflict'))
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))

    expect(
      await screen.findByText('Unable to request a grading batch. Please try again.')
    ).toBeInTheDocument()
    expect(screen.getByText('Q2')).toBeInTheDocument()
  })
  it('shows the accepted answers the grader is applying', async () => {
    grading.claimGradingBatch.mockResolvedValue(claimedSession())
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))

    expect(await screen.findByText('Accepted answers')).toBeInTheDocument()
    expect(screen.getByText('photosynthesis')).toBeInTheDocument()
  })

  it('fills in full marks when a transcribed answer matches', async () => {
    /**
     * The reason for transcribing at all: an exact match is settled from the
     * instructor's accepted list rather than by the grader making the same
     * call for every student.
     */
    grading.claimGradingBatch.mockResolvedValue(claimedSession())
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))
    await userEvent.type(
      await screen.findByLabelText("Student's answer for S001"),
      'photosynthesis'
    )

    expect(screen.getByLabelText('Marks for S001')).toHaveValue(4)
    expect(screen.getByText('Accepted')).toBeInTheDocument()
  })

  it('matches an accepted answer ignoring case and surrounding space', async () => {
    grading.claimGradingBatch.mockResolvedValue(claimedSession())
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))
    await userEvent.type(
      await screen.findByLabelText("Student's answer for S001"),
      '  Photosynthesis  '
    )

    expect(screen.getByLabelText('Marks for S001')).toHaveValue(4)
  })

  it('leaves the marks to the grader when the answer does not match', async () => {
    grading.claimGradingBatch.mockResolvedValue(claimedSession())
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))
    await userEvent.type(
      await screen.findByLabelText("Student's answer for S001"),
      'photosynthisis'
    )

    expect(screen.getByLabelText('Marks for S001')).toHaveValue(null)
    expect(screen.getByText('No match')).toBeInTheDocument()
  })

  it('clears auto-filled marks once the answer stops matching', async () => {
    /**
     * Correcting a transcription typo must not leave behind the marks the
     * earlier text briefly earned.
     */
    grading.claimGradingBatch.mockResolvedValue(claimedSession())
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))
    const answerField = await screen.findByLabelText("Student's answer for S001")
    await userEvent.type(answerField, 'photosynthesis')
    expect(screen.getByLabelText('Marks for S001')).toHaveValue(4)

    await userEvent.type(answerField, 'x')

    expect(screen.getByLabelText('Marks for S001')).toHaveValue(null)
  })

  it('sends the transcribed answer alongside the marks', async () => {
    grading.claimGradingBatch.mockResolvedValue(claimedSession())
    grading.confirmGradingBatch.mockResolvedValue({
      exam_question_id: 55,
      graded_count: 3,
      awaiting_count: 0,
      is_fully_graded: true
    })
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))
    await userEvent.type(
      await screen.findByLabelText("Student's answer for S001"),
      'photosynthesis'
    )
    await userEvent.click(screen.getByRole('button', { name: 'Confirm batch' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(grading.confirmGradingBatch).toHaveBeenCalled())
    const [, entries] = grading.confirmGradingBatch.mock.calls[0]
    expect(entries).toEqual([
      {
        student_question_response_id: 101,
        marks: 4,
        response_text: 'photosynthesis'
      }
    ])
  })

  it('splits the marks evenly across blanks when a blank matches', async () => {
    grading.claimGradingBatch.mockResolvedValue(
      claimedSession({
        question_type: 'cloze',
        blank_keys: ['a', 'b'],
        accepted_answers: [
          { blank_key: 'a', answers: ['0C'] },
          { blank_key: 'b', answers: ['100C'] }
        ]
      })
    )
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade all responses' }))
    await userEvent.type(await screen.findByLabelText('Blank (a) for S001'), '0C')

    // 4 marks over two blanks.
    expect(screen.getByLabelText('Blank (a) marks for S001')).toHaveValue(2)
    expect(screen.getByLabelText('Blank (b) marks for S001')).toHaveValue(null)
  })
})
