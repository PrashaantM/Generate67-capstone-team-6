import React from 'react'
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { NotificationProvider } from '../context/NotificationContext'
import NotificationViewport from '../components/common/NotificationViewport'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  archiveQuestion,
  assignQuestionLabels,
  createQuestion,
  fetchCourseLabels,
  fetchQuestionExamUsage,
  fetchQuestionLabelHistory,
  fetchQuestions,
  importQuestionsCsv,
  removeQuestionLabel,
  updateQuestion,
} from '../api/client'
import QuestionBankDetailPage from '../pages/QuestionBankDetailPage'
import { duplicateQuestionBank, fetchQuestionBank, updateBankStatus, updateQuestionBank } from '../api/question_bank'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import { useAuth } from '../context/AuthContext'

vi.mock('../api/client', () => ({
  archiveQuestion: vi.fn(),
  createQuestion: vi.fn(),
  fetchQuestions: vi.fn(),
  importQuestionsCsv: vi.fn(),
  updateQuestion: vi.fn(),
  fetchCourseLabels: vi.fn(),
  createQuestionLabel: vi.fn(),
  fetchQuestionLabels: vi.fn(),
  assignQuestionLabel: vi.fn(),
  assignQuestionLabels: vi.fn(),
  removeQuestionLabel: vi.fn(),
  fetchQuestionLabelHistory: vi.fn(),
  fetchQuestionExamUsage: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => fallback),
  downloadQuestionBankExport: vi.fn(),
  downloadQuestionBankExportBulk: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBank: vi.fn(),
  duplicateQuestionBank: vi.fn(),
  updateQuestionBank: vi.fn(),
  updateBankStatus: vi.fn(),
}))

// UR2.27: the detail endpoint now reports the caller's rights alongside
// bank fields; owner-scenario fixtures need full access so the existing
// owner-facing assertions (Import/New Question/Edit/Archive/Copy buttons)
// keep rendering as before.
const FULL_ACCESS = { can_edit: true, can_copy: true, can_manage_shares: true }

vi.mock('../api/courses', () => ({
  fetchCourseOfferings: vi.fn(),
  fetchCourses: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../components/questions/QuestionForm', async () => {
  const React = await import('react')

  return {
    default: function MockQuestionForm ({
      initial,
      onSave,
      onCancel,
    }) {
      const values = {
        prompt: 'Created question',
        options: ['Wrong', 'Correct'],
        correct: [1],
        difficulty: 'medium',
        labels: [{ label_id: 1, name: 'Testing', color: null }],
        outcome: 'Test integrations',
        status: 'active',
        questionType: 'mc',
        acceptedAnswers: [],
      }

      return React.createElement(
        'div',
        { 'data-testid': 'question-form' },
        React.createElement(
          'span',
          { 'data-testid': 'initial-prompt' },
          initial?.prompt || ''
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => onSave(initial || values),
          },
          'Submit mock form'
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              onSave({
                prompt: 'Capital of France?',
                questionType: 'short_answer',
                options: [],
                correct: [],
                acceptedAnswers: [
                  { text: 'Paris', blankKey: '' },
                  { text: 'paris', blankKey: '' },
                ],
                difficulty: 'easy',
                labels: [],
                outcome: '',
                status: 'active',
              }),
          },
          'Submit short answer mock form'
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              onSave({
                prompt: '[a] capital of [b]',
                questionType: 'cloze',
                options: [],
                correct: [],
                acceptedAnswers: [
                  { text: 'Paris', blankKey: 'a' },
                  { text: 'France', blankKey: 'b' },
                ],
                difficulty: 'medium',
                labels: [],
                outcome: '',
                status: 'active',
              }),
          },
          'Submit cloze mock form'
        ),
        React.createElement(
          'button',
          { type: 'button', onClick: onCancel },
          'Cancel mock form'
        )
      )
    },
  }
})

const QUESTION = {
  question_id: 10,
  bank_id: 7,
  question_text: 'Existing question',
  difficulty: 'easy',
  labels: [],
  learning_outcome: 'Add numbers',
  status: 'active',
  answer_options: [
    {
      answer_option_id: 1,
      option_text: 'Three',
      default_label: 'A',
      is_correct: false,
    },
    {
      answer_option_id: 2,
      option_text: 'Four',
      default_label: 'B',
      is_correct: true,
    },
  ],
}

function NavLinkToBank () {
  return <Link to="/banks/99">Go to bank 99</Link>
}

// Export CSV / Copy to another course / Share with instructors all live
// behind the header's "More" dropdown -- open it before looking for one of
// those items.
function openMoreMenu () {
  fireEvent.click(screen.getByRole('button', { name: /^More/ }))
}

function renderPage (path = '/banks/7') {
  return render(
    <NotificationProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/banks/:bankId"
            element={<QuestionBankDetailPage />}
          />
        </Routes>
      </MemoryRouter>
      <NotificationViewport />
    </NotificationProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchQuestions.mockResolvedValue({ data: [QUESTION] })
  createQuestion.mockResolvedValue({ data: QUESTION })
  updateQuestion.mockResolvedValue({ data: QUESTION })
  archiveQuestion.mockResolvedValue({ data: null })
  importQuestionsCsv.mockResolvedValue({ added: 2, errors: [] })
  fetchQuestionBank.mockResolvedValue({
    data: { bank_id: 7, course_id: 3, bank_name: 'Midterm Bank', created_by_user_id: 1, question_count: 1, status: 'active', ...FULL_ACCESS },
  })
  fetchCourseOfferings.mockResolvedValue({ data: [] })
  fetchCourseLabels.mockResolvedValue([])
  fetchQuestionLabelHistory.mockResolvedValue([])
  fetchQuestionExamUsage.mockResolvedValue([])
  fetchCourses.mockResolvedValue({ data: [] })
  duplicateQuestionBank.mockResolvedValue({ data: { bank_id: 99 } })
  updateQuestionBank.mockResolvedValue({ data: {} })
  updateBankStatus.mockResolvedValue({ data: {} })
  useAuth.mockReturnValue({ user: { user_id: 1 } })
  mockNavigate.mockClear()
  vi.stubGlobal('confirm', vi.fn(() => true))
})

describe('QuestionBankDetailPage', () => {
  it('renders a breadcrumb to Courses and the bank\'s Question Banks list', async () => {
    renderPage()
    await screen.findByText('Existing question')

    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Question Banks' })).toHaveAttribute('href', '/courses/3/banks')
    expect(screen.getByText('Midterm Bank', { selector: 'span' })).toBeInTheDocument()
  })

  it('includes the offering in the breadcrumb when arriving from an offering context', async () => {
    fetchCourseOfferings.mockResolvedValue({
      data: [{ offering_id: 132, term: 'Fall', year: 2026, section: 'A' }],
    })

    renderPage('/banks/7?offering=132')
    await screen.findByText('Existing question')

    expect(fetchCourseOfferings).toHaveBeenCalledWith(3)
    const offeringCrumb = await screen.findByRole('link', { name: 'Fall 2026 · Section A' })
    expect(offeringCrumb).toHaveAttribute('href', '/?course=3')

    expect(screen.getByRole('link', { name: 'Question Banks' })).toHaveAttribute('href', '/courses/3/banks?offeringId=132')
  })

  it('roots the breadcrumb at Question Banks (not Courses) when arriving with ?courseId=', async () => {
    renderPage('/banks/7?courseId=3')
    await screen.findByText('Existing question')

    expect(screen.getByRole('link', { name: 'Question Banks' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Courses' })).not.toBeInTheDocument()
  })

  it('does not let a stale offering lookup from the previous bank leak into the breadcrumb after navigating cross-course without remounting', async () => {
    // Regression test: navigating from /banks/:bankId straight to another
    // /banks/:bankId (e.g. after Copy to Another Course) doesn't remount the
    // page, so an in-flight fetchCourseOfferings call for the bank we left
    // must not clobber state once we've moved on to a bank in another
    // course with no offering context.
    fetchQuestionBank.mockImplementation((id) =>
      Promise.resolve({
        data:
          id === '7'
            ? { bank_id: 7, course_id: 3, bank_name: 'Midterm Bank', created_by_user_id: 1, ...FULL_ACCESS }
            : { bank_id: 99, course_id: 5, bank_name: 'Copied Bank', created_by_user_id: 1, ...FULL_ACCESS },
      })
    )

    let resolveOfferings
    fetchCourseOfferings.mockImplementation((id) =>
      String(id) === '3'
        ? new Promise((resolve) => { resolveOfferings = resolve })
        : Promise.resolve({ data: [] })
    )

    render(
      <NotificationProvider>
        <MemoryRouter initialEntries={['/banks/7?offering=132']}>
          <Routes>
            <Route
              path="/banks/:bankId"
              element={(
                <>
                  <NavLinkToBank />
                  <QuestionBankDetailPage />
                </>
              )}
            />
          </Routes>
        </MemoryRouter>
      </NotificationProvider>
    )

    await screen.findByText('Midterm Bank', { selector: 'span' })

    // Navigate to a bank in a different course, with no offering, before
    // the course-3 offerings request resolves.
    fireEvent.click(screen.getByText('Go to bank 99'))
    await screen.findByText('Copied Bank', { selector: 'span' })

    expect(screen.getByRole('link', { name: 'Question Banks' })).toHaveAttribute('href', '/courses/5/banks')

    // The stale course-3 offerings request finally resolves.
    resolveOfferings({ data: [{ offering_id: 132, term: 'Fall', year: 2026, section: 'A' }] })

    // Give the resolved promise's state update a chance to land, then
    // confirm it did not resurrect the old offering breadcrumb.
    await waitFor(() => expect(screen.getByText('Copied Bank', { selector: 'span' })).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: 'Fall 2026 · Section A' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Question Banks' })).toHaveAttribute('href', '/courses/5/banks')
  })

  it('scrolls to and highlights a question deep-linked via ?question=', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    renderPage('/banks/7?question=10')
    await screen.findByText('Existing question')

    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled())
    expect(scrollIntoView.mock.instances[0].id).toBe('question-10')
  })

  it('loads and displays questions for the selected bank', async () => {
    renderPage()

    expect(
      screen.getByText('Loading questions...')
    ).toBeInTheDocument()

    expect(
      await screen.findByText('Existing question')
    ).toBeInTheDocument()

    expect(fetchQuestions).toHaveBeenCalledWith('7', 'active')
    expect(screen.getByText('Q1')).toBeInTheDocument()

    // Options are collapsed until the row is expanded, so the page scales
    // to many questions instead of showing every option for all of them.
    expect(screen.queryByText('Four (correct)')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Existing question'))
    expect(await screen.findByText('Four (correct)')).toBeInTheDocument()
  })

  it('shows FR3.1 exam coverage in its own Exam usage column', async () => {
    fetchQuestions.mockResolvedValue({
      data: [{ ...QUESTION, exam_coverage_count: 2 }],
    })

    renderPage()

    expect(await screen.findByRole('columnheader', { name: 'Exam usage' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument()
    expect(await screen.findByText('Used in 2 exams')).toBeInTheDocument()

    const usageHeader = screen.getByRole('columnheader', { name: 'Exam usage' })
    const statusHeader = screen.getByRole('columnheader', { name: 'Status' })
    expect(usageHeader).not.toBe(statusHeader)
  })

  it('uses singular "exam" when coverage count is 1', async () => {
    fetchQuestions.mockResolvedValue({
      data: [{ ...QUESTION, exam_coverage_count: 1 }],
    })

    renderPage()

    expect(await screen.findByText('Used in 1 exam')).toBeInTheDocument()
  })

  it('hides the coverage badge when exam_coverage_count is 0', async () => {
    fetchQuestions.mockResolvedValue({
      data: [{ ...QUESTION, exam_coverage_count: 0 }],
    })

    renderPage()
    await screen.findByText('Existing question')

    expect(screen.queryByText(/Used in/)).not.toBeInTheDocument()
    expect(await screen.findByRole('columnheader', { name: 'Exam usage' })).toBeInTheDocument()
  })

  it('numbers questions sequentially by position, not by database id', async () => {
    fetchQuestions.mockResolvedValue({
      data: [
        QUESTION,
        { ...QUESTION, question_id: 838, question_text: 'Second question' },
      ],
    })

    renderPage()

    await screen.findByText('Existing question')

    expect(screen.getByText('Q1')).toBeInTheDocument()
    expect(screen.getByText('Q2')).toBeInTheDocument()
    expect(screen.queryByText('Q838')).not.toBeInTheDocument()
  })

  it('creates a question with the backend payload and refreshes', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(
      screen.getByRole('button', { name: 'New Question' })
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Submit mock form' })
    )

    await waitFor(() => {
      expect(createQuestion).toHaveBeenCalledWith('7', {
        question_text: 'Created question',
        difficulty: 'medium',
        topic: null,
        learning_outcome: 'Test integrations',
        status: 'active',
        question_type: 'mc',
        answer_options: [
          { option_text: 'Wrong' },
          { option_text: 'Correct' },
        ],
        correct_option_indices: [1],
        label_ids: [1],
      })
    })

    expect(fetchQuestions).toHaveBeenCalledTimes(2)
    expect(
      await screen.findByText('Question created successfully.')
    ).toBeInTheDocument()
  })

  it('posts short_answer accepted_answers without MC options', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'New Question' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Submit short answer mock form' })
    )

    await waitFor(() => {
      expect(createQuestion).toHaveBeenCalledWith('7', {
        question_text: 'Capital of France?',
        difficulty: 'easy',
        topic: null,
        learning_outcome: null,
        status: 'active',
        question_type: 'short_answer',
        label_ids: [],
        accepted_answers: [
          { answer_text: 'Paris', blank_key: null },
          { answer_text: 'paris', blank_key: null },
        ],
      })
    })
  })

  it('posts cloze accepted_answers with blank_key values', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'New Question' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Submit cloze mock form' })
    )

    await waitFor(() => {
      expect(createQuestion).toHaveBeenCalledWith('7', {
        question_text: '[a] capital of [b]',
        difficulty: 'medium',
        topic: null,
        learning_outcome: null,
        status: 'active',
        question_type: 'cloze',
        label_ids: [],
        accepted_answers: [
          { answer_text: 'Paris', blank_key: 'a' },
          { answer_text: 'France', blank_key: 'b' },
        ],
      })
    })
  })

  it('shows type badges, Bank only hint, and accepted answers when expanded', async () => {
    fetchQuestions.mockResolvedValue({
      data: [
        {
          ...QUESTION,
          question_id: 11,
          question_text: 'Capital of France?',
          question_type: 'short_answer',
          exam_eligible: false,
          answer_options: [
            {
              answer_option_id: 9,
              option_text: 'Paris',
              default_label: null,
              is_correct: true,
              is_displayed: false,
            },
          ],
        },
        {
          ...QUESTION,
          question_id: 12,
          question_text: 'Water freezes at 0C',
          question_type: 'tf',
          exam_eligible: true,
          answer_options: [
            {
              answer_option_id: 10,
              option_text: 'True',
              default_label: 'A',
              is_correct: true,
            },
            {
              answer_option_id: 11,
              option_text: 'False',
              default_label: 'B',
              is_correct: false,
            },
          ],
        },
      ],
    })

    renderPage()
    expect(await screen.findByText('Short answer')).toBeInTheDocument()
    expect(screen.getByText('Bank only')).toBeInTheDocument()
    expect(screen.getByText('True / False')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Capital of France?'))
    expect(await screen.findByText(/Accepted answers/i)).toBeInTheDocument()
    expect(screen.getByText('Paris')).toBeInTheDocument()
  })

  it('loads initial values and updates an existing question', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(
      screen.queryByRole('button', { name: 'New Question' })
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('initial-prompt')).toHaveTextContent(
      'Existing question'
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Submit mock form' })
    )

    await waitFor(() => {
      expect(updateQuestion).toHaveBeenCalledWith(
        '7',
        10,
        expect.objectContaining({
          question_text: 'Existing question',
          difficulty: 'easy',
          label_ids: [],
          learning_outcome: 'Add numbers',
          status: 'active',
          correct_option_indices: [1],
        })
      )
    })

    expect(fetchQuestions).toHaveBeenCalledTimes(2)
    expect(
      await screen.findByText('Question updated successfully.')
    ).toBeInTheDocument()
  })

  it('archives a question and refreshes the list', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(
      screen.getByRole('button', { name: 'Archive' })
    )

    await waitFor(() => {
      expect(archiveQuestion).toHaveBeenCalledWith('7', 10)
    })

    expect(fetchQuestions).toHaveBeenCalledTimes(2)
    expect(
      await screen.findByText('Question archived successfully.')
    ).toBeInTheDocument()
  })

  it('disables all question actions when the question bank itself is archived', async () => {
    fetchQuestionBank.mockResolvedValue({
      data: { bank_id: 7, course_id: 3, bank_name: 'Midterm Bank', status: 'archived', ...FULL_ACCESS },
    })

    renderPage()
    await screen.findByText('Existing question')

    expect(screen.getByRole('button', { name: 'Import Questions' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'New Question' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeDisabled()
  })

  it('disables the Activate button for an archived question when the bank is also archived', async () => {
    fetchQuestions.mockResolvedValue({
      data: [{ ...QUESTION, status: 'archived' }],
    })
    fetchQuestionBank.mockResolvedValue({
      data: { bank_id: 7, course_id: 3, bank_name: 'Midterm Bank', status: 'archived', ...FULL_ACCESS },
    })

    renderPage()
    await screen.findByText('Existing question')

    expect(screen.getByRole('button', { name: 'Activate' })).toBeDisabled()
  })

  it('displays backend validation errors from save requests', async () => {
    createQuestion.mockRejectedValueOnce({
      response: {
        data: {
          detail: [
            { msg: 'Question text is invalid.' },
            { msg: 'Select a correct answer.' },
          ],
        },
      },
    })

    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(
      screen.getByRole('button', { name: 'New Question' })
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Submit mock form' })
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Question text is invalid. Select a correct answer.'
    )
    expect(fetchQuestions).toHaveBeenCalledTimes(1)
  })

  it('rejects an invalid bank route without calling the API', async () => {
    renderPage('/banks/not-a-number')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid question bank ID.'
    )
    expect(fetchQuestions).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: 'New Question' })
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Import Questions' })
    ).toBeDisabled()
  })

  it('places Import Questions to the left of New Question', async () => {
    renderPage()
    await screen.findByText('Existing question')

    const importButton = screen.getByRole('button', { name: 'Import Questions' })
    const createButton = screen.getByRole('button', { name: 'New Question' })
    const buttons = screen.getAllByRole('button')
    const headerButtons = buttons.filter(
      (button) =>
        button === importButton || button === createButton
    )

    expect(headerButtons[0]).toBe(importButton)
    expect(headerButtons[1]).toBe(createButton)
  })

  it('shows N questions under the title', async () => {
    renderPage()
    await screen.findByText('Existing question')

    expect(screen.getByText('1 question')).toBeInTheDocument()
  })

  it('renames the bank and reflects the new name immediately', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Rename bank' }))
    const nameInput = await screen.findByLabelText('Bank name')
    fireEvent.change(nameInput, { target: { value: 'Renamed Bank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(updateQuestionBank).toHaveBeenCalledWith('7', 3, { bank_name: 'Renamed Bank' })
    })
    expect(await screen.findByText('Renamed Bank', { selector: 'h1' })).toBeInTheDocument()
  })

  it('archives the bank after confirmation and flips the icon to unarchive', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Archive bank' }))

    await waitFor(() => {
      expect(updateBankStatus).toHaveBeenCalledWith('7', 3, 'archived')
    })
    expect(await screen.findByRole('button', { name: 'Unarchive bank' })).toBeInTheDocument()
  })

  it('does not archive the bank when the confirmation is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))

    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Archive bank' }))

    expect(updateBankStatus).not.toHaveBeenCalled()
  })

  it('opens the export modal from the Export button', async () => {
    renderPage()
    await screen.findByText('Existing question')

    expect(screen.queryByText('Export Question Bank')).not.toBeInTheDocument()

    openMoreMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export CSV' }))

    expect(await screen.findByText('Export Question Bank')).toBeInTheDocument()
  })

  it('shows the Copy action for the bank owner and opens the copy modal', async () => {
    fetchCourses.mockResolvedValue({
      data: [
        { course_id: 3, course_code: 'CS101', course_name: 'Own current course', created_by_user_id: 1, status: 'active' },
        { course_id: 5, course_code: 'CS202', course_name: 'Own other course', created_by_user_id: 1, status: 'active' },
        { course_id: 8, course_code: 'CS303', course_name: 'Archived course', created_by_user_id: 1, status: 'archived' },
        { course_id: 9, course_code: 'CS404', course_name: 'Collaborator course', created_by_user_id: 2, status: 'active' },
      ],
    })

    renderPage()
    await screen.findByText('Existing question')

    openMoreMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy to another course' }))

    expect(await screen.findByText('Copy Question Bank')).toBeInTheDocument()

    const options = screen.getAllByRole('option').map((option) => option.textContent)
    expect(options).toContain('CS202 — Own other course')
    expect(options).toContain('CS404 — Collaborator course')
    expect(options).not.toContain('CS101 — Own current course')
    expect(options).not.toContain('CS303 — Archived course')
  })

  it('accepts multi-character input in the new bank name field without losing focus', async () => {
    fetchCourses.mockResolvedValue({
      data: [{ course_id: 5, course_code: 'CS202', course_name: 'Own other course', created_by_user_id: 1, status: 'active' }],
    })

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Existing question')

    openMoreMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy to another course' }))
    await screen.findByText('Copy Question Bank')

    // Regression test: Modal used to re-run its focus effect whenever the
    // consumer's onClose reference changed, which happened on every
    // keystroke here and yanked focus back to the dialog after each
    // character. Typing key-by-key (unlike fireEvent.change, which sets
    // the whole value in one shot) is what actually exercises that bug.
    const nameInput = screen.getByLabelText(/New bank name/)
    await user.type(nameInput, 'My Copy')

    expect(nameInput).toHaveValue('My Copy')
  })

  it('does not show the Copy action when the current user does not own the bank', async () => {
    fetchQuestionBank.mockResolvedValue({
      data: { bank_id: 7, course_id: 3, bank_name: 'Midterm Bank', created_by_user_id: 2 },
    })

    renderPage()
    await screen.findByText('Existing question')

    openMoreMenu()
    expect(screen.queryByRole('button', { name: 'Copy to another course' })).not.toBeInTheDocument()
  })

  it('shows Copy and edit controls for an edit share recipient, but not Share', async () => {
    fetchQuestionBank.mockResolvedValue({
      data: {
        bank_id: 7,
        course_id: 3,
        bank_name: 'Midterm Bank',
        created_by_user_id: 2,
        can_edit: true,
        can_copy: true,
        can_manage_shares: false,
      },
    })

    renderPage()
    await screen.findByText('Existing question')

    openMoreMenu()
    expect(screen.getByRole('menuitem', { name: 'Copy to another course' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share with instructors' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New Question' })).toBeInTheDocument()
  })

  it('hides edit, copy, and share controls for a view-only share recipient', async () => {
    fetchQuestionBank.mockResolvedValue({
      data: {
        bank_id: 7,
        course_id: 3,
        bank_name: 'Midterm Bank',
        created_by_user_id: 2,
        can_edit: false,
        can_copy: false,
        can_manage_shares: false,
      },
    })

    renderPage()
    await screen.findByText('Existing question')

    expect(screen.queryByRole('button', { name: 'New Question' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import Questions' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy to Another Course' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share / Manage' })).not.toBeInTheDocument()
    expect(screen.getByText(/view-only access/i)).toBeInTheDocument()
    // Viewing is still allowed -- the bank's questions render read-only.
    expect(screen.getByText('Existing question')).toBeInTheDocument()
  })

  it('disables label editing for a view-only share recipient', async () => {
    fetchQuestionBank.mockResolvedValue({
      data: {
        bank_id: 7,
        course_id: 3,
        bank_name: 'Midterm Bank',
        created_by_user_id: 2,
        can_edit: false,
        can_copy: false,
        can_manage_shares: false,
      },
    })
    fetchQuestions.mockResolvedValue({
      data: [{ ...QUESTION, labels: [{ label_id: 1, name: 'Chapter 1', color: '#3e5590' }] }],
    })

    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByText('Existing question').closest('tr'))

    const addLabelInput = await screen.findByLabelText('Add label')
    expect(addLabelInput).toBeDisabled()
    expect(screen.getAllByText('Chapter 1').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Remove label Chapter 1' })).not.toBeInTheDocument()
  })

  it('applies bulk labels with the bank id, not just the question id', async () => {
    fetchCourseLabels.mockResolvedValue([{ label_id: 5, name: 'Chapter 1', color: '#3e5590' }])
    assignQuestionLabels.mockResolvedValue({})

    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Select Questions' }))
    fireEvent.click(screen.getByLabelText('Select question 1'))
    fireEvent.click(screen.getByRole('button', { name: 'Add Labels' }))

    const addLabelInput = await screen.findByLabelText('Add label')
    fireEvent.change(addLabelInput, { target: { value: 'Chapter 1' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Chapter 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    await waitFor(() => {
      expect(assignQuestionLabels).toHaveBeenCalledWith('7', 10, [5])
    })
  })

  it('removes bulk labels with the bank id, not just the question id', async () => {
    fetchQuestions.mockResolvedValue({
      data: [{ ...QUESTION, labels: [{ label_id: 5, name: 'Chapter 1', color: '#3e5590' }] }],
    })
    fetchCourseLabels.mockResolvedValue([{ label_id: 5, name: 'Chapter 1', color: '#3e5590' }])
    removeQuestionLabel.mockResolvedValue({})

    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Select Questions' }))
    fireEvent.click(screen.getByLabelText('Select question 1'))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Labels' }))

    const addLabelInput = await screen.findByLabelText('Add label')
    fireEvent.change(addLabelInput, { target: { value: 'Chapter 1' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Chapter 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    await waitFor(() => {
      expect(removeQuestionLabel).toHaveBeenCalledWith('7', 10, 5)
    })
  })

  it('bulk-archives selected questions from the Active tab', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Select Questions' }))
    fireEvent.click(screen.getByLabelText('Select question 1'))

    // The active row itself also renders a per-row "Archive" button, so two
    // match this name -- the toolbar's bulk one renders first in the DOM.
    const [bulkArchiveButton] = screen.getAllByRole('button', { name: 'Archive' })
    fireEvent.click(bulkArchiveButton)

    await waitFor(() => {
      expect(archiveQuestion).toHaveBeenCalledWith('7', 10)
    })
    expect(
      await screen.findByText('Archived 1 question(s).')
    ).toBeInTheDocument()
  })

  it('reloads the list even when a bulk archive fails, so any partial successes are not left stale', async () => {
    archiveQuestion.mockRejectedValueOnce(new Error('boom'))

    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Select Questions' }))
    fireEvent.click(screen.getByLabelText('Select question 1'))

    const [bulkArchiveButton] = screen.getAllByRole('button', { name: 'Archive' })
    fireEvent.click(bulkArchiveButton)

    // One initial load on mount, one more after the failed bulk archive.
    await waitFor(() => {
      expect(fetchQuestions).toHaveBeenCalledTimes(2)
    })
  })

  it('disables bulk Add/Remove Labels on the Archived tab, offering Activate instead', async () => {
    fetchQuestions.mockResolvedValue({
      data: [{ ...QUESTION, status: 'archived' }],
    })

    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('tab', { name: 'Archived' }))
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Select Questions' }))
    fireEvent.click(screen.getByLabelText('Select question 1'))

    expect(screen.getByRole('button', { name: 'Add Labels' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove Labels' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()

    // The archived row itself also renders a per-row "Activate" button, so
    // two match this name -- the toolbar's bulk one renders first in the DOM.
    const [bulkActivateButton] = screen.getAllByRole('button', { name: 'Activate' })
    fireEvent.click(bulkActivateButton)

    await waitFor(() => {
      expect(updateQuestion).toHaveBeenCalledWith('7', 10, { status: 'active' })
    })
    expect(
      await screen.findByText('Activated 1 question(s).')
    ).toBeInTheDocument()
  })

  it('submits a copy and navigates to the newly created bank', async () => {
    fetchCourses.mockResolvedValue({
      data: [{ course_id: 5, course_code: 'CS202', course_name: 'Own other course', created_by_user_id: 1, status: 'active' }],
    })

    renderPage()
    await screen.findByText('Existing question')

    openMoreMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy to another course' }))
    await screen.findByText('Copy Question Bank')

    fireEvent.change(screen.getByLabelText(/Target course/), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))

    await waitFor(() =>
      expect(duplicateQuestionBank).toHaveBeenCalledWith('7', {
        targetCourseId: 5,
        targetOfferingId: null,
        newName: '',
      })
    )
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/banks/99'))
  })

  it('loads offerings for the chosen target course and includes the selected one in the request', async () => {
    fetchCourses.mockResolvedValue({
      data: [{ course_id: 5, course_code: 'CS202', course_name: 'Own other course', created_by_user_id: 1, status: 'active' }],
    })
    fetchCourseOfferings.mockResolvedValue({
      data: [
        { offering_id: 41, term: 'Fall', year: 2026, section: 'A', status: 'active' },
        { offering_id: 42, term: 'Winter', year: 2027, section: 'B', status: 'archived' },
      ],
    })

    renderPage()
    await screen.findByText('Existing question')

    openMoreMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy to another course' }))
    await screen.findByText('Copy Question Bank')

    const offeringSelect = screen.getByLabelText(/Course offering/)
    expect(offeringSelect).toBeDisabled()

    fireEvent.change(screen.getByLabelText(/Target course/), { target: { value: '5' } })

    await waitFor(() => expect(fetchCourseOfferings).toHaveBeenCalledWith('5'))
    expect(offeringSelect).not.toBeDisabled()

    const optionLabels = screen.getAllByRole('option').map((option) => option.textContent)
    expect(optionLabels).toContain('Fall 2026 · Section A')
    expect(optionLabels).not.toContain('Winter 2027 · Section B')

    fireEvent.change(offeringSelect, { target: { value: '41' } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))

    await waitFor(() =>
      expect(duplicateQuestionBank).toHaveBeenCalledWith('7', {
        targetCourseId: 5,
        targetOfferingId: 41,
        newName: '',
      })
    )
  })

  it('shows a backend error when copying fails', async () => {
    fetchCourses.mockResolvedValue({
      data: [{ course_id: 5, course_code: 'CS202', course_name: 'Own other course', created_by_user_id: 1, status: 'active' }],
    })
    duplicateQuestionBank.mockRejectedValue({
      response: { data: { detail: 'A question bank with this name already exists for this course' } },
    })

    renderPage()
    await screen.findByText('Existing question')

    openMoreMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy to another course' }))
    await screen.findByText('Copy Question Bank')

    fireEvent.change(screen.getByLabelText(/Target course/), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))

    expect(
      await screen.findByText('A question bank with this name already exists for this course')
    ).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  function selectQuestionFile(content, filename = 'questions.csv') {
    const file = new File([content], filename, { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText('Question import file'), {
      target: { files: [file] },
    })
    return file
  }

  it('opens an import panel showing the destination bank and does not import until a file is selected', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    expect(screen.getByText(/Importing into:/)).toHaveTextContent('Midterm Bank')
    // The footer's Import button is always visible, but disabled until a
    // file has been chosen and previewed.
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
    expect(importQuestionsCsv).not.toHaveBeenCalled()
  })

  it('shows a preview of the parsed question fields after a file is selected', async () => {
    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    selectQuestionFile('prompt,option_a,option_b,correct,difficulty\nWhat is 2+2?,3,4,B,easy\n')

    expect(await screen.findByText('What is 2+2?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled()
  })

  it('marks invalid rows with an explanation and does not silently import them', async () => {
    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    selectQuestionFile('prompt,option_a,option_b,correct,difficulty\n,3,4,Z,easy\n')

    expect(await screen.findByText(/Missing required field: prompt/)).toBeInTheDocument()
    expect(screen.getByText(/Correct answer Z does not match any option/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
    expect(importQuestionsCsv).not.toHaveBeenCalled()
  })

  it('lets a user cancel the import without saving by closing the modal', async () => {
    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    selectQuestionFile('prompt,option_a,option_b,correct,difficulty\nWhat is 2+2?,3,4,B,easy\n')
    await screen.findByText('What is 2+2?')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByText('What is 2+2?')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Questions' })).toBeInTheDocument()
    expect(importQuestionsCsv).not.toHaveBeenCalled()
  })

  it('does not render a redundant Cancel Import button', async () => {
    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    expect(screen.queryByRole('button', { name: 'Cancel Import' })).not.toBeInTheDocument()
  })

  it('imports csv successfully, reloads questions, and reports imported/rejected counts', async () => {
    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    const file = selectQuestionFile(
      'prompt,option_a,option_b,correct,difficulty\n' +
      'What is 2+2?,3,4,B,easy\n' +
      'What is 3+3?,5,6,B,medium\n'
    )
    await screen.findByText('What is 2+2?')
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    await waitFor(() => {
      expect(importQuestionsCsv).toHaveBeenCalledWith('7', file)
    })

    expect(fetchQuestions).toHaveBeenCalledTimes(2)
    expect(
      await screen.findByText('Imported 2 question(s) into "Midterm Bank".')
    ).toBeInTheDocument()
  })

  it('shows single csv validation error with row number from the backend', async () => {
    importQuestionsCsv.mockRejectedValueOnce({
      response: {
        data: {
          added: 0,
          errors: [{ row: 3, message: 'A question with this prompt already exists' }],
        },
      },
    })

    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    selectQuestionFile('prompt,option_a,option_b,correct,difficulty\nWhat is 2+2?,3,4,B,easy\n')
    await screen.findByText('What is 2+2?')
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(
      await screen.findByText(/Row 3: A question with this prompt already exists/)
    ).toBeInTheDocument()
  })

  it('shows bank-not-found as page error not csv validation', async () => {
    importQuestionsCsv.mockRejectedValueOnce({
      response: {
        status: 404,
        data: { detail: 'Question bank not found' },
      },
    })

    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    selectQuestionFile('prompt,option_a,option_b,correct,difficulty\nWhat is 2+2?,3,4,B,easy\n')
    await screen.findByText('What is 2+2?')
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(
      await screen.findByText(/Question bank not found/i)
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Import validation failed:')
    ).not.toBeInTheDocument()
  })

  it('shows multiple csv validation errors from the backend', async () => {
    importQuestionsCsv.mockRejectedValueOnce({
      response: {
        data: {
          added: 0,
          errors: [
            { row: 2, message: 'A question with this prompt already exists' },
            { row: 3, message: 'A question with this prompt already exists' },
          ],
        },
      },
    })

    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))

    selectQuestionFile('prompt,option_a,option_b,correct,difficulty\nWhat is 2+2?,3,4,B,easy\n')
    await screen.findByText('What is 2+2?')
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(
      await screen.findAllByText(/A question with this prompt already exists/)
    ).toHaveLength(2)
  })

  it('documents supported import formats in the UI', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))
    expect(screen.getByText(/prompt, option_a, option_b, correct, difficulty/)).toBeInTheDocument()
    expect(screen.getByText('AIKEN')).toBeInTheDocument()
    expect(screen.getByText('Blackboard')).toBeInTheDocument()
    expect(screen.getByText('Respondus')).toBeInTheDocument()
  })

  it('shows which CSV labels already exist and which will be created', async () => {
    fetchCourseLabels.mockResolvedValue([{ label_id: 1, name: 'Arithmetic', color: null }])

    renderPage()
    await screen.findByText('Existing question')
    fireEvent.click(screen.getByRole('button', { name: 'Import Questions' }))
    await waitFor(() => expect(fetchCourseLabels).toHaveBeenCalledWith(3))

    selectQuestionFile(
      'prompt,option_a,option_b,correct,difficulty,labels\n' +
      'What is 2+2?,3,4,B,easy,Arithmetic;Geometry\n'
    )

    expect(await screen.findByText(/Existing labels:/)).toHaveTextContent('✓ Arithmetic')
    expect(screen.getByText(/New labels/)).toHaveTextContent('+ Geometry')
  })
})
