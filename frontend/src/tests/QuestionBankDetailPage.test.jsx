import React from 'react'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  archiveQuestion,
  createQuestion,
  fetchQuestions,
  importQuestionsCsv,
  updateQuestion,
} from '../api/client'
import QuestionBankDetailPage from '../pages/QuestionBankDetailPage'
import { duplicateQuestionBank, fetchQuestionBank } from '../api/question_bank'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'

const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../api/client', () => ({
  archiveQuestion: vi.fn(),
  createQuestion: vi.fn(),
  fetchQuestions: vi.fn(),
  importQuestionsCsv: vi.fn(),
  updateQuestion: vi.fn(),
  addQuestionTag: vi.fn(),
  removeQuestionTag: vi.fn(),
  fetchQuestionTagHistory: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBank: vi.fn(),
  duplicateQuestionBank: vi.fn(),
}))

vi.mock('../api/courses', () => ({
  fetchCourseOfferings: vi.fn(),
  fetchCourses: vi.fn(),
}))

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
        topic: 'Testing',
        outcome: 'Test integrations',
        status: 'active',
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
  topic: 'Arithmetic',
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

function renderPage (path = '/banks/7') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/banks/:bankId"
          element={<QuestionBankDetailPage />}
        />
      </Routes>
    </MemoryRouter>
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
    data: { bank_id: 7, course_id: 3, bank_name: 'Midterm Bank' },
  })
  fetchCourseOfferings.mockResolvedValue({ data: [] })
  fetchCourses.mockResolvedValue({
    data: [
      { course_id: 1, course_name: 'Data Structures', status: 'active' },
      { course_id: 2, course_name: 'Archived Course', status: 'archived' },
    ],
  })
  duplicateQuestionBank.mockResolvedValue({ data: { bank_id: 99 } })
  mockNavigate.mockClear()
  vi.stubGlobal('confirm', vi.fn(() => true))
})

describe('QuestionBankDetailPage', () => {
  it('renders a breadcrumb to Courses and the bank\'s Question Banks list', async () => {
    renderPage()
    await screen.findByText('Existing question')

    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
    expect(screen.getByRole('link', { name: 'Question Banks' })).toHaveAttribute(
      'href',
      '/courses/3/banks'
    )
    expect(screen.getByText('Midterm Bank', { selector: 'span' })).toBeInTheDocument()
  })

  it('includes the offering in the breadcrumb when arriving from an offering context', async () => {
    fetchCourseOfferings.mockResolvedValue({
      data: [{ offering_id: 132, term: 'Fall', year: 2026, section: 'A' }],
    })

    renderPage('/banks/7?offering=132')
    await screen.findByText('Existing question')

    expect(fetchCourseOfferings).toHaveBeenCalledWith(3)
    expect(screen.getByRole('link', { name: 'Fall 2026 · Section A' })).toHaveAttribute(
      'href',
      '/courses/3?offering=132'
    )
    expect(screen.getByRole('link', { name: 'Question Banks' })).toHaveAttribute(
      'href',
      '/courses/3/banks?offeringId=132'
    )
  })

  it('loads and displays questions for the selected bank', async () => {
    renderPage()

    expect(
      screen.getByText('Loading questions...')
    ).toBeInTheDocument()

    expect(
      await screen.findByText('Existing question')
    ).toBeInTheDocument()

    expect(fetchQuestions).toHaveBeenCalledWith('7')
    expect(screen.getByText('Q1')).toBeInTheDocument()
    expect(screen.getByText('Four (correct)')).toBeInTheDocument()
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
      screen.getByRole('button', { name: 'Create Question' })
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Submit mock form' })
    )

    await waitFor(() => {
      expect(createQuestion).toHaveBeenCalledWith('7', {
        question_text: 'Created question',
        difficulty: 'medium',
        topic: 'Testing',
        learning_outcome: 'Test integrations',
        status: 'active',
        answer_options: [
          { option_text: 'Wrong' },
          { option_text: 'Correct' },
        ],
        correct_option_indices: [1],
      })
    })

    expect(fetchQuestions).toHaveBeenCalledTimes(2)
    expect(
      await screen.findByText('Question created successfully.')
    ).toBeInTheDocument()
  })

  it('loads initial values and updates an existing question', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(
      screen.queryByRole('button', { name: 'Create Question' })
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
          topic: 'Arithmetic',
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

    expect(window.confirm).toHaveBeenCalledOnce()
    expect(fetchQuestions).toHaveBeenCalledTimes(2)
    expect(
      await screen.findByText('Question archived successfully.')
    ).toBeInTheDocument()
  })

  it('does not archive when confirmation is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))

    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(
      screen.getByRole('button', { name: 'Archive' })
    )

    expect(archiveQuestion).not.toHaveBeenCalled()
    expect(fetchQuestions).toHaveBeenCalledTimes(1)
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
      screen.getByRole('button', { name: 'Create Question' })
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
      screen.getByRole('button', { name: 'Create Question' })
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Import Question' })
    ).toBeDisabled()
  })

  it('places Import Question to the left of Create Question', async () => {
    renderPage()
    await screen.findByText('Existing question')

    const importButton = screen.getByRole('button', { name: 'Import Question' })
    const createButton = screen.getByRole('button', { name: 'Create Question' })
    const buttons = screen.getAllByRole('button')
    const headerButtons = buttons.filter(
      (button) =>
        button === importButton || button === createButton
    )

    expect(headerButtons[0]).toBe(importButton)
    expect(headerButtons[1]).toBe(createButton)
  })

  it('does not import until a file is selected', async () => {
    renderPage()
    await screen.findByText('Existing question')

    fireEvent.click(screen.getByRole('button', { name: 'Import Question' }))

    expect(importQuestionsCsv).not.toHaveBeenCalled()
  })

  it('imports csv successfully and reloads questions', async () => {
    renderPage()
    await screen.findByText('Existing question')

    const file = new File(
      ['prompt,option_a,option_b,correct\nQ?,yes,no,A\n'],
      'questions.csv',
      { type: 'text/csv' }
    )
    fireEvent.change(screen.getByLabelText('question import file'), {
      target: { files: [file] },
    })

    await waitFor(() => {
      expect(importQuestionsCsv).toHaveBeenCalledWith('7', file)
    })

    expect(fetchQuestions).toHaveBeenCalledTimes(2)
    expect(
      await screen.findByText('Imported 2 question(s).')
    ).toBeInTheDocument()
  })

  it('shows single csv validation error with row number', async () => {
    importQuestionsCsv.mockRejectedValueOnce({
      response: {
        data: {
          added: 0,
          errors: [{ row: 3, message: 'Missing required field: prompt' }],
        },
      },
    })

    renderPage()
    await screen.findByText('Existing question')

    const file = new File(['bad'], 'questions.csv', { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText('question import file'), {
      target: { files: [file] },
    })

    expect(
      await screen.findByText(/Row 3: Missing required field: prompt/)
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

    const file = new File(['csv'], 'questions.csv', { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText('question import file'), {
      target: { files: [file] },
    })

    expect(
      await screen.findByText(/Question bank not found/i)
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Import validation failed:')
    ).not.toBeInTheDocument()
  })

  it('shows multiple csv validation errors', async () => {
    importQuestionsCsv.mockRejectedValueOnce({
      response: {
        data: {
          added: 0,
          errors: [
            { row: 2, message: 'Missing required field: prompt' },
            { row: 3, message: 'Invalid correct answer: Z' },
          ],
        },
      },
    })

    renderPage()
    await screen.findByText('Existing question')

    const file = new File(['bad'], 'questions.csv', { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText('question import file'), {
      target: { files: [file] },
    })

    expect(
      await screen.findByText(/Row 2: Missing required field: prompt/)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Row 3: Invalid correct answer: Z/)
    ).toBeInTheDocument()
  })

  it('documents supported import formats in the UI', async () => {
    renderPage()
    await screen.findByText('Existing question')

    expect(screen.getByText('Supports CSV')).toBeInTheDocument()
  })

  it('hides edit controls and shows a read-only banner for non-owners', async () => {
    fetchQuestionBank.mockResolvedValue({
      data: {
        bank_id: 7,
        course_id: 3,
        bank_name: 'Midterm Bank',
        course_name: 'Data Structures',
        is_owner: false,
      },
    })

    renderPage()
    await screen.findByText('Existing question')

    expect(
      screen.getByText('This question bank belongs to the course "Data Structures" and is read-only.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create Question' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import Question' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
  })

  it('shows edit controls and no banner for owners', async () => {
    fetchQuestionBank.mockResolvedValue({
      data: { bank_id: 7, course_id: 3, bank_name: 'Midterm Bank', is_owner: true },
    })

    renderPage()
    await screen.findByText('Existing question')

    expect(screen.queryByText(/is read-only/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create Question' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })

  it('hides edit controls while the bank has not loaded yet, including after a failed fetch', async () => {
    let rejectFetch
    fetchQuestionBank.mockReturnValue(
      new Promise((_, reject) => { rejectFetch = reject })
    )

    renderPage()
    await screen.findByText('Existing question')

    expect(screen.queryByRole('button', { name: 'Create Question' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import Question' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()

    rejectFetch(new Error('network error'))

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Create Question' })).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: 'Import Question' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  })

  describe('duplicate dialog', () => {
    function submitDuplicateButton () {
      const dialog = screen.getByText('Duplicate Question Bank').closest('div')
      return within(dialog).getByRole('button', { name: 'Duplicate' })
    }

    it('shows the Duplicate action on a read-only shared bank', async () => {
      fetchQuestionBank.mockResolvedValue({
        data: {
          bank_id: 7,
          course_id: 3,
          bank_name: 'Midterm Bank',
          course_name: 'Data Structures',
          is_owner: false,
        },
      })

      renderPage()
      await screen.findByText('Existing question')

      expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    })

    it('pre-fills the name and only lists active courses', async () => {
      renderPage()
      await screen.findByText('Existing question')

      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

      expect(await screen.findByText('Duplicate Question Bank')).toBeInTheDocument()
      expect(screen.getByLabelText('New bank name')).toHaveValue('Midterm Bank (Copy)')

      await waitFor(() => expect(fetchCourses).toHaveBeenCalled())
      expect(
        await screen.findByRole('option', { name: 'Data Structures' })
      ).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Archived Course' })).not.toBeInTheDocument()
    })

    it('cancel closes the dialog without sending a request', async () => {
      renderPage()
      await screen.findByText('Existing question')

      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
      await screen.findByText('Duplicate Question Bank')

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(screen.queryByText('Duplicate Question Bank')).not.toBeInTheDocument()
      expect(duplicateQuestionBank).not.toHaveBeenCalled()
    })

    it('submits the name and selected course to the API', async () => {
      renderPage()
      await screen.findByText('Existing question')

      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
      await screen.findByText('Duplicate Question Bank')
      await waitFor(() => expect(fetchCourses).toHaveBeenCalled())

      fireEvent.change(screen.getByLabelText('New bank name'), {
        target: { value: 'A Great Copy' },
      })
      fireEvent.change(screen.getByLabelText('Target course'), {
        target: { value: '1' },
      })
      fireEvent.click(submitDuplicateButton())

      await waitFor(() => {
        expect(duplicateQuestionBank).toHaveBeenCalledWith('7', {
          new_name: 'A Great Copy',
          target_course_id: 1,
        })
      })
    })

    it('shows a loading state while the request is in flight', async () => {
      let resolveDuplicate
      duplicateQuestionBank.mockReturnValue(
        new Promise(resolve => { resolveDuplicate = resolve })
      )

      renderPage()
      await screen.findByText('Existing question')

      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
      await screen.findByText('Duplicate Question Bank')
      await waitFor(() => expect(fetchCourses).toHaveBeenCalled())

      fireEvent.change(screen.getByLabelText('Target course'), { target: { value: '1' } })
      fireEvent.click(submitDuplicateButton())

      expect(await screen.findByRole('button', { name: 'Duplicating...' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

      resolveDuplicate({ data: { bank_id: 99 } })
      await waitFor(() => expect(mockNavigate).toHaveBeenCalled())
    })

    it('shows a 409 name conflict inline and keeps the dialog open', async () => {
      duplicateQuestionBank.mockRejectedValue({
        response: { status: 409, data: { detail: 'A question bank with this name already exists for this course' } },
      })

      renderPage()
      await screen.findByText('Existing question')

      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
      await screen.findByText('Duplicate Question Bank')
      await waitFor(() => expect(fetchCourses).toHaveBeenCalled())

      fireEvent.change(screen.getByLabelText('Target course'), { target: { value: '1' } })
      fireEvent.click(submitDuplicateButton())

      expect(
        await screen.findByText('A question bank with this name already exists for this course')
      ).toBeInTheDocument()
      expect(screen.getByText('Duplicate Question Bank')).toBeInTheDocument()
      expect(mockNavigate).not.toHaveBeenCalled()
    })

    it('navigates to the new bank detail route on success', async () => {
      duplicateQuestionBank.mockResolvedValue({ data: { bank_id: 42 } })

      renderPage()
      await screen.findByText('Existing question')

      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
      await screen.findByText('Duplicate Question Bank')
      await waitFor(() => expect(fetchCourses).toHaveBeenCalled())

      fireEvent.change(screen.getByLabelText('Target course'), { target: { value: '1' } })
      fireEvent.click(submitDuplicateButton())

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/banks/42')
      })
    })

    it('closes the dialog on success, since navigating to /banks/:bankId does not remount the page', async () => {
      duplicateQuestionBank.mockResolvedValue({ data: { bank_id: 42 } })

      renderPage()
      await screen.findByText('Existing question')

      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
      await screen.findByText('Duplicate Question Bank')
      await waitFor(() => expect(fetchCourses).toHaveBeenCalled())

      fireEvent.change(screen.getByLabelText('Target course'), { target: { value: '1' } })
      fireEvent.click(submitDuplicateButton())

      await waitFor(() => {
        expect(screen.queryByText('Duplicate Question Bank')).not.toBeInTheDocument()
      })
    })
  })
})
