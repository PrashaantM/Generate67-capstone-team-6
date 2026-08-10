import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ManualGradingPanel from '../components/exams/ManualGradingPanel'

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  getBackendErrorMessage: vi.fn((error, fallback) => error?.detail ?? fallback)
}))

vi.mock('../api/grading', () => ({
  getGradingQueue: vi.fn(),
  getQuestionResponses: vi.fn(),
  saveResponseMarks: vi.fn(),
  recordRemainingAsZero: vi.fn(),
  searchGradingResponses: vi.fn(),
  regradeResponse: vi.fn(),
  getResponseGradeHistory: vi.fn(),
  getExamGradeHistory: vi.fn()
}))

vi.mock('../utils/jwt', () => ({
  decodeJwtPayload: vi.fn(),
  getStoredToken: vi.fn(),
  storedTokenRole: vi.fn(() => 'instructor'),
  // 2 throughout: the fixtures give another grader's work user 3, so a row is
  // somebody else's exactly when it says so.
  storedTokenUserId: vi.fn(() => 2)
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
  status: 'In progress',
  grader_progress: []
}

function response (overrides = {}) {
  return {
    student_question_response_id: 101,
    student_id: 1,
    student_number: 'S001',
    first_name: 'Asha',
    last_name: 'Patel',
    variant_label: '1',
    grading_status: 'pending',
    marks_awarded: 0,
    blanks: [],
    grader_comment: null,
    graded_by_user_id: null,
    graded_by_name: null,
    graded_at: null,
    ...overrides
  }
}

function questionResponses (overrides = {}) {
  return {
    exam_id: 10,
    exam_question_id: 55,
    question_number: 2,
    question_text: 'Explain photosynthesis.',
    question_type: 'short_answer',
    marks: 4,
    blank_keys: [],
    accepted_answers: [{ blank_key: null, answers: ['photosynthesis'] }],
    graded_count: 0,
    awaiting_count: 2,
    responses: [
      response(),
      response({
        student_question_response_id: 102,
        student_id: 2,
        student_number: 'S002',
        first_name: 'Noah',
        last_name: 'Lee'
      })
    ],
    ...overrides
  }
}

function saved (overrides = {}) {
  return {
    student_question_response_id: 101,
    exam_question_id: 55,
    marks_awarded: 4,
    grading_status: 'graded',
    graded_by_name: 'Instructor User',
    graded_at: '2026-08-09T12:00:00+00:00',
    graded_count: 1,
    awaiting_count: 1,
    is_fully_graded: false,
    ...overrides
  }
}

function renderPanel () {
  return render(<ManualGradingPanel examId="10" onGraded={vi.fn()} />)
}

/**
 * The Student ID column of the grading grid, top to bottom.
 *
 * Read from the rendered rows rather than from state, because the order is the
 * thing under test and a sort that never reached the markup would pass.
 */
function studentIdColumn () {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map(row => row.querySelector('td')?.textContent?.trim())
    .filter(value => value?.startsWith('S'))
}

/**
 * Pick Correct, Partial or Incorrect for one student's answer.
 *
 * The choices are icon-only, so their names come from the radio underneath
 * rather than from visible text, and they are found within the group the slot
 * names rather than by a label repeating the student on every one.
 */
async function choose (slotName, studentNumber, label) {
  const group = screen.getByRole('radiogroup', { name: `${slotName} for ${studentNumber}` })
  await userEvent.click(within(group).getByRole('radio', { name: label }))
}

async function openQuestion () {
  await userEvent.click(await screen.findByRole('button', { name: 'Grade' }))
  await screen.findByText(/S001/)
}

describe('ManualGradingPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    jwt.storedTokenRole.mockReturnValue('instructor')
    jwt.storedTokenUserId.mockReturnValue(2)
    grading.getGradingQueue.mockResolvedValue({ exam_id: 10, questions: [SHORT_ANSWER_QUESTION] })
    grading.getQuestionResponses.mockResolvedValue(questionResponses())
    grading.saveResponseMarks.mockResolvedValue(saved())
    grading.getExamGradeHistory.mockResolvedValue({ exam_id: 10, total: 0, entries: [] })
  })

  const CHANGE = {
    grade_history_id: 1,
    student_question_response_id: 101,
    exam_question_id: 55,
    question_number: 2,
    student_id: 1,
    student_number: 'S001',
    first_name: 'Asha',
    last_name: 'Patel',
    previous_marks: 1,
    new_marks: 3,
    reason: 'Marked the wrong line',
    changed_by_name: 'Sam Okafor',
    changed_by_email: 'sam@example.com',
    changed_at: '2026-08-09T12:00:00+00:00'
  }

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

  it('shows how much each grader has done and how much is left', async () => {
    /**
     * What replaced the reservation. Nothing here blocks anyone; it is what
     * two graders on the same question use to divide the rest between them.
     */
    grading.getGradingQueue.mockResolvedValue({
      exam_id: 10,
      questions: [
        {
          ...SHORT_ANSWER_QUESTION,
          awaiting_count: 1,
          grader_progress: [
            { grader_user_id: 3, name: 'Sam Okafor', graded_count: 6 },
            { grader_user_id: 4, name: 'Dana Reid', graded_count: 3 }
          ]
        }
      ]
    })
    renderPanel()

    expect(
      await screen.findByText('Sam Okafor 6 · Dana Reid 3 · 1 left')
    ).toBeInTheDocument()
  })

  it('opens a question without reserving it and shows a row per student', async () => {
    renderPanel()
    await openQuestion()

    expect(grading.getQuestionResponses).toHaveBeenCalledWith('10', 55)
    expect(screen.getByText(/S002/)).toBeInTheDocument()
  })

  it('saves a response as soon as its answer is graded correct', async () => {
    /**
     * The point of the change: nothing is held in the browser waiting for a
     * Confirm that settles fifty responses at once.
     */
    renderPanel()
    await openQuestion()
    await choose('Grade', 'S001', 'Correct')

    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalled())
    expect(grading.saveResponseMarks).toHaveBeenCalledWith(101, {
      marks: 4,
      graderComment: null
    })
  })

  it('saves an incorrect answer as a deliberate zero', async () => {
    renderPanel()
    await openQuestion()
    await choose('Grade', 'S001', 'Incorrect')

    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalled())
    expect(grading.saveResponseMarks).toHaveBeenCalledWith(101, {
      marks: 0,
      graderComment: null
    })
  })

  it('leaves every other response alone when one is saved', async () => {
    renderPanel()
    await openQuestion()
    await choose('Grade', 'S001', 'Correct')

    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalledTimes(1))
    expect(grading.saveResponseMarks.mock.calls[0][0]).toBe(101)
  })

  it('holds a cloze response back until every blank is graded', async () => {
    /**
     * Saving per row instead would write the response after its first blank,
     * counting the rest as zero: it would leave the awaiting count, count
     * towards the statistics, and belong to whoever left it half done.
     */
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({ question_type: 'cloze', blank_keys: ['a', 'b'] })
    )
    renderPanel()
    await openQuestion()

    await choose('Blank (a)', 'S001', 'Correct')
    expect(grading.saveResponseMarks).not.toHaveBeenCalled()

    await choose('Blank (b)', 'S001', 'Incorrect')

    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalled())
    // 4 marks over two blanks.
    expect(grading.saveResponseMarks).toHaveBeenCalledWith(101, {
      blanks: [
        { blank_key: 'a', marks: 2 },
        { blank_key: 'b', marks: 0 }
      ],
      graderComment: null
    })
  })

  it('sends the blank of a cloze that has only one', async () => {
    /**
     * A one-blank cloze draws a single slot, like a short answer does, so a
     * payload chosen by counting slots sent it down the short answer path and
     * read a key nothing had written: the response saved as zero however it
     * had been graded.
     */
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({ question_type: 'cloze', blank_keys: ['a'] })
    )
    renderPanel()
    await openQuestion()

    await choose('Blank (a)', 'S001', 'Correct')

    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalled())
    // The one blank is worth all 4 of the question's marks.
    expect(grading.saveResponseMarks).toHaveBeenCalledWith(101, {
      blanks: [{ blank_key: 'a', marks: 4 }],
      graderComment: null
    })
  })

  it('asks before a grade another grader recorded is changed', async () => {
    /**
     * Not a permission check -- anyone who may grade the exam may change any
     * mark on it, and the change is kept in the history either way. It is
     * there because a row saves the instant a circle is pressed, and the
     * circle for the row above is a few pixels away.
     */
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        responses: [
          response({
            grading_status: 'graded',
            marks_awarded: 4,
            graded_by_user_id: 3,
            graded_by_name: 'Sam Okafor'
          })
        ]
      })
    )
    renderPanel()
    await openQuestion()
    await choose('Grade', 'S001', 'Incorrect')

    expect(
      await screen.findByText('This answer was graded by Sam Okafor. Change it?')
    ).toBeInTheDocument()
    expect(grading.saveResponseMarks).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Change' }))

    await waitFor(() =>
      expect(grading.saveResponseMarks).toHaveBeenCalledWith(101, {
        marks: 0,
        graderComment: null
      })
    )
  })

  it('asks before feedback is saved over another grader\'s mark', async () => {
    /**
     * The confirmation used to sit on the judgement circles alone. A row
     * graded earlier reopens with its choice already selected, so the feedback
     * box and the partial marks box were both reachable without pressing a
     * circle, and leaving either one wrote over somebody else's mark without
     * ever asking.
     */
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        responses: [
          response({
            grading_status: 'graded',
            marks_awarded: 4,
            graded_by_user_id: 3,
            graded_by_name: 'Sam Okafor'
          })
        ]
      })
    )
    renderPanel()
    await openQuestion()

    await userEvent.type(
      screen.getByLabelText('Feedback for student S001'),
      'see me'
    )
    await userEvent.tab()

    expect(
      await screen.findByText('This answer was graded by Sam Okafor. Change it?')
    ).toBeInTheDocument()
    expect(grading.saveResponseMarks).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Change' }))

    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalled())
  })

  it('leaves a regraded cloze unfilled rather than showing it all zero', async () => {
    /**
     * A regrade entered as one figure deletes the per-blank breakdown and
     * keeps the total, so the response comes back graded with no blanks.
     * Filling those in as zeros showed a settled response as every blank
     * incorrect, then saved the zeros over the student's real mark as soon as
     * the row was touched at all.
     */
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        question_type: 'cloze',
        blank_keys: ['a', 'b'],
        responses: [
          response({
            grading_status: 'graded',
            marks_awarded: 3,
            blanks: [],
            graded_by_user_id: 2,
            graded_by_name: 'Instructor User'
          })
        ]
      })
    )
    renderPanel()
    await openQuestion()

    const blankA = screen.getByRole('radiogroup', { name: 'Blank (a) for S001' })
    expect(
      within(blankA).getByRole('radio', { name: 'Incorrect' })
    ).not.toBeChecked()

    await userEvent.type(
      screen.getByLabelText('Feedback for student S001'),
      'checked again'
    )
    await userEvent.tab()

    expect(grading.saveResponseMarks).not.toHaveBeenCalled()
  })

  it('refreshes the analysis once the question is closed, not per response', async () => {
    /**
     * Refreshing per response rebuilt the exam's statistics on every circle
     * pressed -- the write clears the cache, so nothing was reused -- put the
     * page into its busy state each time, and reset the variant the analysis
     * had been filtered down to.
     */
    const onGraded = vi.fn()
    render(<ManualGradingPanel examId="10" onGraded={onGraded} />)
    await openQuestion()

    await choose('Grade', 'S001', 'Correct')
    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalled())
    expect(onGraded).not.toHaveBeenCalled()

    // The dialog carries two buttons named Close: the shared Modal's header
    // "x" and this panel's own footer button. The footer one is the one a
    // grader presses when they are finished with a question, and it is the
    // later of the two in the DOM.
    const closeButtons = screen.getAllByRole('button', { name: 'Close' })
    await userEvent.click(closeButtons[closeButtons.length - 1])

    await waitFor(() => expect(onGraded).toHaveBeenCalled())
  })

  it('asks only once for the same row', async () => {
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        responses: [
          response({
            grading_status: 'graded',
            marks_awarded: 4,
            graded_by_user_id: 3,
            graded_by_name: 'Sam Okafor'
          })
        ]
      })
    )
    renderPanel()
    await openQuestion()

    await choose('Grade', 'S001', 'Incorrect')
    await userEvent.click(await screen.findByRole('button', { name: 'Change' }))
    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalled())

    await choose('Grade', 'S001', 'Correct')

    expect(
      screen.queryByText('This answer was graded by Sam Okafor. Change it?')
    ).not.toBeInTheDocument()
    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalledTimes(2))
  })

  it('does not ask before a grader changes their own entry', async () => {
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        responses: [
          response({
            grading_status: 'graded',
            marks_awarded: 4,
            graded_by_user_id: 2,
            graded_by_name: 'Instructor User'
          })
        ]
      })
    )
    renderPanel()
    await openQuestion()
    await choose('Grade', 'S001', 'Incorrect')

    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument()
  })

  it('says what a changed row moved from, and nothing on a first grade', async () => {
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        responses: [
          response({
            grading_status: 'graded',
            marks_awarded: 4,
            graded_by_user_id: 3,
            graded_by_name: 'Sam Okafor'
          }),
          response({
            student_question_response_id: 102,
            student_id: 2,
            student_number: 'S002',
            first_name: 'Noah',
            last_name: 'Lee'
          })
        ]
      })
    )
    grading.saveResponseMarks.mockResolvedValue(saved({ marks_awarded: 0 }))
    renderPanel()
    await openQuestion()

    await choose('Grade', 'S001', 'Incorrect')
    await userEvent.click(await screen.findByRole('button', { name: 'Change' }))

    expect(await screen.findByText('Changed from 4 to 0')).toBeInTheDocument()

    // The second student had no mark to move, so their row says who graded it
    // rather than claiming a change.
    grading.saveResponseMarks.mockResolvedValue(
      saved({ student_question_response_id: 102, marks_awarded: 4 })
    )
    await choose('Grade', 'S002', 'Correct')

    await waitFor(() => expect(grading.saveResponseMarks).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('Changed from 0 to 4')).not.toBeInTheDocument()
  })

  it('shows a response another grader already settled, with their name', async () => {
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        responses: [
          response({
            grading_status: 'graded',
            marks_awarded: 4,
            graded_by_user_id: 3,
            graded_by_name: 'Sam Okafor'
          })
        ]
      })
    )
    renderPanel()
    await openQuestion()

    expect(screen.getByText('Graded by Sam Okafor')).toBeInTheDocument()
    // Only the marks are stored, so the choice is read back out of them.
    const group = screen.getByRole('radiogroup', { name: 'Grade for S001' })
    expect(within(group).getByRole('radio', { name: 'Correct' })).toBeChecked()
  })

  it('opens a marks box for a partial answer only', async () => {
    renderPanel()
    await openQuestion()
    expect(screen.queryByLabelText('Marks for S001')).not.toBeInTheDocument()

    await choose('Grade', 'S001', 'Partial')

    // Half of the question's 4 marks, as a starting point to overtype.
    expect(screen.getByLabelText('Marks for S001')).toHaveValue(2)
  })

  it('opens partial at half of what a blank is worth', async () => {
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        question_type: 'cloze',
        marks: 5,
        blank_keys: ['a', 'b', 'c']
      })
    )
    renderPanel()
    await openQuestion()
    await choose('Blank (a)', 'S001', 'Partial')

    // The blank is worth 1.66 of the question's 5.
    expect(screen.getByLabelText('Blank (a) marks for S001')).toHaveValue(0.83)
  })

  it('holds partial marks to what the question is worth', async () => {
    renderPanel()
    await openQuestion()
    await choose('Grade', 'S001', 'Partial')
    await userEvent.clear(screen.getByLabelText('Marks for S001'))
    await userEvent.type(screen.getByLabelText('Marks for S001'), '9')

    expect(screen.getByLabelText('Marks for S001')).toHaveValue(4)
  })

  it('saves the partial figure when the grader leaves the box', async () => {
    renderPanel()
    await openQuestion()
    await choose('Grade', 'S001', 'Partial')
    await userEvent.clear(screen.getByLabelText('Marks for S001'))
    await userEvent.type(screen.getByLabelText('Marks for S001'), '3')
    await userEvent.tab()

    await waitFor(() =>
      expect(grading.saveResponseMarks).toHaveBeenLastCalledWith(101, {
        marks: 3,
        graderComment: null
      })
    )
  })

  it('drops partial marks when the grade is changed away from partial', async () => {
    renderPanel()
    await openQuestion()
    await choose('Grade', 'S001', 'Partial')
    await userEvent.clear(screen.getByLabelText('Marks for S001'))
    await userEvent.type(screen.getByLabelText('Marks for S001'), '3')
    await choose('Grade', 'S001', 'Incorrect')

    await waitFor(() =>
      expect(grading.saveResponseMarks).toHaveBeenLastCalledWith(101, {
        marks: 0,
        graderComment: null
      })
    )
  })

  it('tells the grader to work from the exam paper', async () => {
    renderPanel()
    await openQuestion()

    expect(
      screen.getByText('Compare each answer with the exam paper.')
    ).toBeInTheDocument()
  })

  it('puts the accepted answer on the row it is being applied to', async () => {
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        question_type: 'cloze',
        blank_keys: ['a', 'b'],
        accepted_answers: [
          { blank_key: 'a', answers: ['0C'] },
          { blank_key: 'b', answers: ['100C'] }
        ]
      })
    )
    renderPanel()
    await openQuestion()

    // Two students, two blanks each.
    expect(screen.getAllByText('(a)')).toHaveLength(2)
    expect(screen.getAllByText('0C')).toHaveLength(2)
  })

  it('orders the grid by a student column and reverses it', async () => {
    renderPanel()
    await openQuestion()
    expect(studentIdColumn()).toEqual(['S001', 'S002'])

    await userEvent.click(screen.getByRole('button', { name: 'Sort by Last name' }))
    expect(studentIdColumn()).toEqual(['S002', 'S001'])

    await userEvent.click(screen.getByRole('button', { name: 'Sort by Last name' }))
    expect(studentIdColumn()).toEqual(['S001', 'S002'])
  })

  it('drops a sort column on the third click', async () => {
    renderPanel()
    await openQuestion()
    const header = screen.getByRole('columnheader', { name: /Last name/ })
    const button = screen.getByRole('button', { name: 'Sort by Last name' })

    await userEvent.click(button)
    expect(header).toHaveAttribute('aria-sort', 'ascending')
    await userEvent.click(button)
    expect(header).toHaveAttribute('aria-sort', 'descending')
    await userEvent.click(button)
    expect(header).toHaveAttribute('aria-sort', 'none')
  })

  it('stacks sort columns so a second one breaks the first one\'s ties', async () => {
    grading.getQuestionResponses.mockResolvedValue(
      questionResponses({
        responses: [
          response({ student_number: 'S003', first_name: 'Zoe', last_name: 'Adams' }),
          response({
            student_question_response_id: 102,
            student_number: 'S001',
            first_name: 'Ana',
            last_name: 'Adams'
          })
        ]
      })
    )
    renderPanel()
    await openQuestion()

    await userEvent.click(screen.getByRole('button', { name: 'Sort by Last name' }))
    // Both are Adams, so the loaded order still stands.
    expect(studentIdColumn()).toEqual(['S003', 'S001'])

    await userEvent.click(screen.getByRole('button', { name: 'Sort by First name' }))

    expect(studentIdColumn()).toEqual(['S001', 'S003'])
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

  it('does not report a saved regrade as failed when the search box is empty', async () => {
    /**
     * The results stay on screen after the box is cleared, so a regrade can be
     * started with no term left to search on. Searching on an empty one
     * answers 422, and that was reported as a regrade that had failed to save
     * when it had already been written.
     */
    grading.searchGradingResponses.mockResolvedValue([
      {
        student_question_response_id: 101,
        student_number: 'S001',
        first_name: 'Asha',
        last_name: 'Patel',
        question_number: 2,
        marks_awarded: 1,
        marks: 4
      }
    ])
    grading.regradeResponse.mockResolvedValue({
      exam_question_id: 55,
      graded_count: 1,
      awaiting_count: 1,
      is_fully_graded: false
    })
    grading.getResponseGradeHistory.mockResolvedValue({ entries: [] })
    renderPanel()

    const box = await screen.findByRole('searchbox')
    await userEvent.type(box, 'S001{enter}')
    await userEvent.click(await screen.findByRole('button', { name: 'Regrade' }))

    await userEvent.clear(box)
    grading.searchGradingResponses.mockClear()

    await userEvent.type(screen.getByLabelText('Reason for change'), 'Remarked')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Regrade' })
    )

    await waitFor(() => expect(grading.regradeResponse).toHaveBeenCalled())
    expect(grading.searchGradingResponses).not.toHaveBeenCalled()
    expect(
      screen.queryByText('Unable to save the marks')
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

  it('reports a question it could not open without losing the queue', async () => {
    grading.getQuestionResponses.mockRejectedValue(new Error('boom'))
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Grade' }))

    expect(
      await screen.findByText('Unable to open this question. Please try again.')
    ).toBeInTheDocument()
    expect(screen.getByText('Q2')).toBeInTheDocument()
  })

  it('lists every mark change on the exam', async () => {
    /**
     * The question a change was made on is usually not known in advance, so
     * the exam-wide list is the one reachable from the tab itself.
     */
    grading.getExamGradeHistory.mockResolvedValue({
      exam_id: 10,
      total: 1,
      entries: [CHANGE]
    })
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Show history' }))

    expect(grading.getExamGradeHistory).toHaveBeenCalledWith('10', {
      examQuestionId: null,
      limit: 50,
      offset: 0
    })
    expect(await screen.findByText('Marked the wrong line')).toBeInTheDocument()
  })

  it('opens the changes for one question from that question\'s row', async () => {
    grading.getExamGradeHistory.mockResolvedValue({
      exam_id: 10,
      total: 1,
      entries: [CHANGE]
    })
    renderPanel()

    await userEvent.click(
      await screen.findByRole('button', { name: 'Show history for Q2' })
    )

    expect(grading.getExamGradeHistory).toHaveBeenCalledWith('10', {
      examQuestionId: 55,
      limit: 50,
      offset: 0
    })
    expect(await screen.findByText('Showing Q2 only')).toBeInTheDocument()
  })

  it('says so when nothing has been changed on the exam', async () => {
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Show history' }))

    expect(
      await screen.findByText('No grades have been changed on this exam.')
    ).toBeInTheDocument()
  })
})
