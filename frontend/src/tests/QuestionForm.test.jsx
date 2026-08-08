import React from 'react'
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchCourseLabels } from '../api/client'
import QuestionForm from '../components/questions/QuestionForm'

vi.mock('../api/client', () => ({
  fetchCourseLabels: vi.fn(),
  createQuestionLabel: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => fallback),
}))

beforeEach(() => {
  vi.clearAllMocks()
  fetchCourseLabels.mockResolvedValue([])
})

function renderForm (props = {}) {
  const onSave = props.onSave ?? vi.fn()
  const onCancel = props.onCancel ?? vi.fn()

  render(
    <QuestionForm
      {...props}
      onSave={onSave}
      onCancel={onCancel}
    />
  )

  return { onSave, onCancel }
}

function enterQuestion (text = 'What is 2 + 2?') {
  fireEvent.change(screen.getByLabelText(/question text/i), {
    target: { value: text },
  })
}

function setOption (label, value) {
  fireEvent.change(screen.getByLabelText(`Option ${label}`), {
    target: { value },
  })
}

function markCorrect (label) {
  fireEvent.click(
    screen.getByLabelText(`Mark option ${label} as correct`)
  )
}

function completeOptions ({
  values = ['One', 'Two', 'Three', 'Four', 'Five'],
  correct = ['B'],
} = {}) {
  values.forEach((value, index) => {
    setOption(String.fromCharCode(65 + index), value)
  })

  correct.forEach(markCorrect)
}

function attemptSave () {
  fireEvent.click(screen.getByRole('button', { name: 'Save to Bank' }))
}

describe('QuestionForm', () => {
  it('shows all three sections (question, answer options, metadata) on one page', () => {
    renderForm()

    expect(screen.getByLabelText(/question text/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Option A')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Easy' })).toBeInTheDocument()
    expect(screen.getByLabelText(/learning outcome/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/^status$/i)).toBeInTheDocument()
  })

  it('requires question text before saving', () => {
    const { onSave } = renderForm()

    attemptSave()

    expect(
      screen.getByText('Question text is required.')
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/question text/i)).toHaveAttribute(
      'aria-invalid',
      'true'
    )
    expect(onSave).not.toHaveBeenCalled()
  })

  it('scrolls to the topmost error message on a failed save', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    renderForm()
    attemptSave()

    expect(scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'smooth', block: 'center' })
    )
    // "Question text is required." is the first role="alert" in the form
    // (it's the first field), so it must be the element scrolled to --
    // not e.g. a later error like the missing-difficulty one.
    expect(scrollIntoView.mock.instances[0]).toHaveTextContent(
      'Question text is required.'
    )
  })

  it('does not scroll when the save actually succeeds', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    renderForm()
    enterQuestion()
    completeOptions({ correct: ['B'] })
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    attemptSave()

    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('enforces the 5,000-character question limit', () => {
    renderForm()
    const prompt = screen.getByLabelText(/question text/i)

    expect(prompt).toHaveAttribute('maxlength', '5000')

    fireEvent.change(prompt, {
      target: { value: 'a'.repeat(5001) },
    })
    attemptSave()

    expect(
      screen.getByText('Question text cannot exceed 5,000 characters.')
    ).toBeInTheDocument()
    expect(screen.getByText('5001 / 5000 characters')).toBeInTheDocument()
  })

  it('always starts with exactly five labeled answer option slots whose delete buttons are disabled', () => {
    renderForm()
    enterQuestion()

    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(5)
    ;['A', 'B', 'C', 'D', 'E'].forEach((label) => {
      expect(screen.getByLabelText(`Option ${label}`)).toBeInTheDocument()
      expect(screen.getByLabelText(`Delete option ${label}`)).toBeDisabled()
    })
    expect(
      screen.getByRole('button', { name: '+ Add option' })
    ).toBeInTheDocument()
  })

  it('allows adding an option beyond E and removing it again, without letting A-E be removed', () => {
    renderForm()
    enterQuestion()

    fireEvent.click(screen.getByRole('button', { name: '+ Add option' }))

    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(6)
    expect(screen.getByLabelText('Option F')).toBeInTheDocument()
    expect(screen.getByLabelText('Delete option F')).not.toBeDisabled()
    expect(screen.getByLabelText('Delete option A')).toBeDisabled()

    fireEvent.click(screen.getByLabelText('Delete option F'))

    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(5)
    expect(screen.queryByLabelText('Option F')).not.toBeInTheDocument()
  })

  it('requires at least two answer options to contain text', () => {
    renderForm()
    enterQuestion()
    setOption('A', 'Three')

    attemptSave()

    expect(
      screen.getByText('At least 2 answer options must contain text.')
    ).toBeInTheDocument()
  })

  it('allows saving with trailing answer options (e.g. D and E) left blank', () => {
    const { onSave } = renderForm()
    enterQuestion()
    setOption('A', 'Alpha')
    setOption('B', 'Beta')
    setOption('C', 'Gamma')
    markCorrect('B')
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    attemptSave()

    expect(
      screen.queryByText('At least 2 answer options must contain text.')
    ).not.toBeInTheDocument()
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        options: ['Alpha', 'Beta', 'Gamma'],
        correct: [1],
      })
    )
  })

  it('rejects duplicate options after trimming and ignoring case', () => {
    renderForm()
    enterQuestion()
    completeOptions({
      values: ['Same answer', ' same ANSWER ', 'Third', 'Fourth', 'Fifth'],
      correct: ['A'],
    })

    attemptSave()

    expect(
      screen.getByText('Answer options must be unique.')
    ).toBeInTheDocument()
  })

  it('requires at least one non-empty correct answer', () => {
    renderForm()
    enterQuestion()
    completeOptions({ correct: [] })

    attemptSave()

    expect(
      screen.getByText('Select exactly one non-empty correct answer.')
    ).toBeInTheDocument()
  })

  it('has no general feedback section -- per-option feedback replaces it', () => {
    renderForm()

    expect(screen.queryByText(/GENERAL FEEDBACK/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/If correct/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/If incorrect/i)).not.toBeInTheDocument()
  })

  it('starts each option feedback box collapsed behind a "Feedback" toggle', () => {
    renderForm()
    enterQuestion()

    const toggles = screen.getAllByRole('button', { name: /^Feedback$/ })
    expect(toggles).toHaveLength(5)
    toggles.forEach((toggle) => {
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
    })
    expect(
      screen.queryByLabelText('Explain why for option A')
    ).not.toBeInTheDocument()
  })

  it('opens a feedback textarea labeled "Explain Why" when the toggle is clicked', () => {
    renderForm()
    enterQuestion()

    const toggles = screen.getAllByRole('button', { name: /^Feedback$/ })
    fireEvent.click(toggles[0])

    const feedbackBox = screen.getByLabelText('Explain why for option A')
    expect(feedbackBox).toBeInTheDocument()
    expect(feedbackBox).toHaveAttribute('placeholder', 'Explain Why')
    expect(toggles[0]).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(toggles[0])
    expect(
      screen.queryByLabelText('Explain why for option A')
    ).not.toBeInTheDocument()
  })

  it('saves per-option feedback typed into an opened feedback box', () => {
    const { onSave } = renderForm()
    enterQuestion()
    completeOptions({ correct: ['B'] })
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    fireEvent.click(screen.getAllByRole('button', { name: /^Feedback$/ })[1])
    fireEvent.change(screen.getByLabelText('Explain why for option B'), {
      target: { value: 'Correct -- nice work.' },
    })

    attemptSave()

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        optionFeedback: expect.arrayContaining(['Correct -- nice work.']),
      })
    )
  })

  it('starts a feedback box already open when editing a question that has feedback set', () => {
    renderForm({
      initial: {
        prompt: 'Existing question',
        options: ['Wrong', 'Correct'],
        optionFeedback: ['Not quite.', ''],
        correct: [1],
      },
    })

    expect(
      screen.getByLabelText('Explain why for option A')
    ).toHaveValue('Not quite.')
    expect(
      screen.queryByLabelText('Explain why for option B')
    ).not.toBeInTheDocument()
  })

  it('warns up front when editing a question already attached to an exam', () => {
    renderForm({
      initial: {
        prompt: 'Existing question',
        options: ['Wrong', 'Correct'],
        correct: [1],
        examCoverageCount: 2,
      },
    })

    expect(screen.getByText(/used in 2 exams/i)).toBeInTheDocument()
    expect(screen.getByText(/used in 2 exams/i)).toHaveAttribute('role', 'status')
  })

  it('uses singular "exam" in the lock warning when coverage count is 1', () => {
    renderForm({
      initial: {
        prompt: 'Existing question',
        options: ['Wrong', 'Correct'],
        correct: [1],
        examCoverageCount: 1,
      },
    })

    expect(screen.getByText(/used in 1 exam\b/i)).toBeInTheDocument()
  })

  it('shows no exam-lock warning for a question not attached to any exam', () => {
    renderForm({
      initial: {
        prompt: 'Existing question',
        options: ['Wrong', 'Correct'],
        correct: [1],
      },
    })

    expect(screen.queryByText(/used in \d+ exam/i)).not.toBeInTheDocument()
  })

  it('accepts a points value of exactly 0 (e.g. an ungraded Respondus question)', () => {
    const { onSave } = renderForm()
    enterQuestion()
    completeOptions({ correct: ['B'] })
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))
    fireEvent.change(screen.getByLabelText(/points/i), {
      target: { value: '0' },
    })

    attemptSave()

    expect(
      screen.queryByText('Points must be zero or greater, if set.')
    ).not.toBeInTheDocument()
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ points: 0 })
    )
  })

  it('strips +/- signs from points input as the user types', () => {
    renderForm()

    const pointsInput = screen.getByLabelText(/points/i)

    fireEvent.change(pointsInput, { target: { value: '-1' } })
    expect(pointsInput).toHaveValue(1)

    fireEvent.change(pointsInput, { target: { value: '+5' } })
    expect(pointsInput).toHaveValue(5)
  })

  it('blocks +/- keystrokes in the points field before they land', () => {
    renderForm()

    const pointsInput = screen.getByLabelText(/points/i)

    const plusKeyDown = createEvent.keyDown(pointsInput, { key: '+' })
    fireEvent(pointsInput, plusKeyDown)
    expect(plusKeyDown.defaultPrevented).toBe(true)

    const minusKeyDown = createEvent.keyDown(pointsInput, { key: '-' })
    fireEvent(pointsInput, minusKeyDown)
    expect(minusKeyDown.defaultPrevented).toBe(true)

    const digitKeyDown = createEvent.keyDown(pointsInput, { key: '5' })
    fireEvent(pointsInput, digitKeyDown)
    expect(digitKeyDown.defaultPrevented).toBe(false)
  })

  it('truncates points input to at most 2 decimal places', () => {
    renderForm()

    const pointsInput = screen.getByLabelText(/points/i)

    fireEvent.change(pointsInput, { target: { value: '3.14159' } })

    expect(pointsInput).toHaveValue(3.14)
  })

  it('labels the correct-answer column so it is not mistaken for decoration', () => {
    renderForm()
    enterQuestion()

    expect(screen.getByText('Correct')).toBeInTheDocument()
  })

  it('shows Correct answer: none selected until a correct option is marked', () => {
    renderForm()
    enterQuestion()
    completeOptions({ correct: [] })

    for (const status of screen.getAllByRole('status')) {
      expect(status).toHaveTextContent('Correct answer: none selected')
    }
  })

  it('shows an explicit Correct answer label for a single selection', () => {
    renderForm()
    enterQuestion()
    completeOptions({ correct: ['B'] })

    for (const status of screen.getAllByRole('status')) {
      expect(status).toHaveTextContent('Correct answer: B')
    }
    expect(screen.getByText('Correct')).toBeInTheDocument()
  })

  it('shows Correct answers labels for multi-correct selections', () => {
    renderForm()
    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'ma' },
    })
    enterQuestion()
    completeOptions({ correct: ['A', 'C'] })

    for (const status of screen.getAllByRole('status')) {
      expect(status).toHaveTextContent('Correct answers: A, C')
    }
  })

  it('supports selecting one correct answer', () => {
    const { onSave } = renderForm()
    enterQuestion()
    completeOptions({ correct: ['B'] })
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    attemptSave()

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ correct: [1] })
    )
  })

  it('uses radio inputs for MC and checkboxes for MA', () => {
    renderForm()
    enterQuestion()
    completeOptions({ correct: [] })

    expect(screen.getByLabelText('Mark option A as correct')).toHaveAttribute(
      'type',
      'radio'
    )

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'ma' },
    })

    expect(screen.getByLabelText('Mark option A as correct')).toHaveAttribute(
      'type',
      'checkbox'
    )
  })

  it('supports selecting multiple correct answers only for MA', () => {
    const { onSave } = renderForm()
    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'ma' },
    })
    enterQuestion()
    completeOptions({ correct: ['A', 'C'] })
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    attemptSave()

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ questionType: 'ma', correct: [0, 2] })
    )
  })

  it('does not save when edit data contains fewer than two options', () => {
    const { onSave } = renderForm({
      initial: {
        prompt: 'Existing question',
        options: ['Only option'],
        correct: [0],
      },
    })

    attemptSave()

    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Option A')).toBeInTheDocument()
  })

  it('drops blank option slots and remaps correct-answer indexes when saving', () => {
    const { onSave } = renderForm({
      initial: {
        prompt: 'Choose the even numbers.',
        questionType: 'ma',
        options: ['One', 'Two', 'Three', 'Four'],
        correct: [1, 3],
      },
    })

    setOption('A', '')
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))
    attemptSave()

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        questionType: 'ma',
        options: ['Two', 'Three', 'Four'],
        correct: [0, 2],
      })
    )
  })

  it('requires a difficulty before saving', () => {
    const { onSave } = renderForm()
    enterQuestion()
    completeOptions({ correct: ['B'] })

    attemptSave()

    expect(screen.getByText('Select a difficulty.')).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Hard' }))

    expect(screen.queryByText('Select a difficulty.')).not.toBeInTheDocument()

    attemptSave()

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ difficulty: 'hard' })
    )
  })

  it('captures difficulty, labels, learning outcome, and status', async () => {
    fetchCourseLabels.mockResolvedValue([
      { label_id: 1, name: 'Arithmetic', color: null },
    ])

    const { onSave } = renderForm({ courseId: '5' })
    enterQuestion('  What is the sum?  ')
    completeOptions({
      values: ['  Three  ', 'Four', 'Five', 'Six'],
      correct: ['B'],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Medium' }))

    fireEvent.change(screen.getByLabelText('Add label'), {
      target: { value: 'Arithmetic' },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Arithmetic' }))

    fireEvent.change(screen.getByLabelText(/learning outcome/i), {
      target: { value: '  Add whole numbers.  ' },
    })

    const status = screen.getByLabelText(/^status$/i)
    expect(status).toHaveValue('active')
    fireEvent.change(status, { target: { value: 'draft' } })

    attemptSave()

    expect(onSave).toHaveBeenCalledWith({
      prompt: 'What is the sum?',
      options: ['Three', 'Four', 'Five', 'Six'],
      optionFeedback: ['', '', '', ''],
      correct: [1],
      difficulty: 'medium',
      labels: [{ label_id: 1, name: 'Arithmetic', color: null }],
      outcome: 'Add whole numbers.',
      status: 'draft',
      questionType: 'mc',
      acceptedAnswers: [],
      generalFeedbackCorrect: '',
      generalFeedbackIncorrect: '',
      points: null,
    })
  })

  it('limits learning outcomes to 255 characters', () => {
    renderForm()

    expect(screen.getByLabelText(/learning outcome/i)).toHaveAttribute(
      'maxlength',
      '255'
    )
  })

  it('uses initial values for the edit-question flow', () => {
    const initial = {
      prompt: 'Existing prompt',
      options: ['Alpha', 'Beta', 'Gamma'],
      correct: [0, 2],
      difficulty: 'hard',
      labels: [{ label_id: 1, name: 'Existing label', color: null }],
      outcome: 'Existing learning outcome',
      status: 'draft',
    }

    renderForm({ initial })

    expect(
      screen.getByRole('heading', { name: 'Edit Question' })
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/question text/i)).toHaveValue(
      'Existing prompt'
    )

    expect(screen.getByLabelText('Option A')).toHaveValue('Alpha')
    expect(screen.getByLabelText('Option B')).toHaveValue('Beta')
    expect(screen.getByLabelText('Option C')).toHaveValue('Gamma')
    expect(screen.getByLabelText('Option D')).toHaveValue('')
    expect(screen.getByLabelText('Option E')).toHaveValue('')
    expect(
      screen.getByLabelText('Mark option A as correct')
    ).toBeChecked()
    expect(
      screen.getByLabelText('Mark option C as correct')
    ).toBeChecked()

    expect(screen.getByRole('button', { name: 'Hard' })).toHaveClass(
      /active/
    )
    expect(screen.getAllByText('Existing label').length).toBeGreaterThan(0)
    expect(screen.getByLabelText(/learning outcome/i)).toHaveValue(
      'Existing learning outcome'
    )
    expect(screen.getByLabelText(/^status$/i)).toHaveValue('draft')
  })

  it('clears a correct selection when its option text is emptied', () => {
    renderForm()
    enterQuestion()
    completeOptions({ correct: ['A'] })

    setOption('A', '')

    expect(
      screen.getByLabelText('Mark option A as correct')
    ).not.toBeChecked()
    expect(
      screen.getByLabelText('Mark option A as correct')
    ).toBeDisabled()
  })

  it('calls onCancel', () => {
    const { onCancel } = renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('renders Save and Cancel in the same header row as the title, not at the bottom', () => {
    renderForm()

    const title = screen.getByRole('heading', { name: 'Create Question' })
    const cancelButton = screen.getByRole('button', { name: 'Cancel' })
    const saveButton = screen.getByRole('button', { name: 'Save to Bank' })

    // Cancel/Save sit in their own wrapper div, which is a sibling of the
    // title inside one shared header row -- not a bottom-of-form footer.
    expect(cancelButton.parentElement).toBe(saveButton.parentElement)
    expect(cancelButton.parentElement.parentElement).toBe(title.parentElement)
  })

  it('saves a short_answer payload with lettered accepted answers and no MC options', () => {
    const { onSave } = renderForm({ courseId: '5' })

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'short_answer' },
    })
    enterQuestion('  Capital of France?  ')
    fireEvent.change(screen.getByLabelText('Accepted answer A'), {
      target: { value: '  Paris  ' },
    })
    fireEvent.change(screen.getByLabelText('Accepted answer B'), {
      target: { value: 'paris' },
    })
    fireEvent.click(screen.getByRole('button', { name: '+ Add option' }))
    fireEvent.change(screen.getByLabelText('Accepted answer C'), {
      target: { value: 'PARIS' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    attemptSave()

    expect(onSave).toHaveBeenCalledWith({
      prompt: 'Capital of France?',
      questionType: 'short_answer',
      options: ['', '', '', '', ''],
      optionFeedback: ['', '', '', '', ''],
      correct: [],
      acceptedAnswers: [
        { text: 'Paris', blankKey: '' },
        { text: 'paris', blankKey: '' },
        { text: 'PARIS', blankKey: '' },
      ],
      difficulty: 'easy',
      labels: [],
      outcome: '',
      status: 'active',
      generalFeedbackCorrect: '',
      generalFeedbackIncorrect: '',
      points: null,
    })
    expect(screen.queryByLabelText('Option A')).not.toBeInTheDocument()
  })

  it('saves a cloze payload with lettered blanks and possible answers per blank', async () => {
    const { onSave } = renderForm({ courseId: '5' })

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'cloze' },
    })
    enterQuestion('(a) is the capital of (b).')
    expect(await screen.findByText('Blank (a)')).toBeInTheDocument()
    expect(await screen.findByText('Blank (b)')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Blank a answer A'), {
      target: { value: 'Paris' },
    })
    fireEvent.change(screen.getByLabelText('Blank a answer B'), {
      target: { value: 'paris' },
    })
    fireEvent.change(screen.getByLabelText('Blank b answer A'), {
      target: { value: 'France' },
    })
    fireEvent.change(screen.getByLabelText('Blank b answer B'), {
      target: { value: 'france' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Medium' }))

    attemptSave()

    expect(onSave).toHaveBeenCalledWith({
      prompt: '(a) is the capital of (b).',
      questionType: 'cloze',
      options: ['', '', '', '', ''],
      optionFeedback: ['', '', '', '', ''],
      correct: [],
      acceptedAnswers: [
        { text: 'Paris', blankKey: 'a' },
        { text: 'paris', blankKey: 'a' },
        { text: 'France', blankKey: 'b' },
        { text: 'france', blankKey: 'b' },
      ],
      difficulty: 'medium',
      labels: [],
      outcome: '',
      status: 'active',
      generalFeedbackCorrect: '',
      generalFeedbackIncorrect: '',
      points: null,
    })
  })

  it('derives cloze blank cards from prompt markers and reuses letters after middle remove', async () => {
    renderForm()

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'cloze' },
    })
    expect(await screen.findByText('Blank (a)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+ Add blank' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Add blank' }))
    expect(await screen.findByText('Blank (b)')).toBeInTheDocument()
    expect(await screen.findByText('Blank (c)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove blank b' }))
    expect(screen.queryByText('Blank (b)')).not.toBeInTheDocument()
    expect(screen.getByText('Blank (a)')).toBeInTheDocument()
    expect(screen.getByText('Blank (c)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+ Add blank' }))
    expect(await screen.findByText('Blank (b)')).toBeInTheDocument()
    expect(screen.getAllByText(/Blank \([abc]\)/)).toHaveLength(3)
  })

  it('rejects cloze when a blank has fewer than two possible answers', async () => {
    const { onSave } = renderForm()

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'cloze' },
    })
    enterQuestion('(a) capital')
    expect(await screen.findByLabelText('Blank a answer A')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Blank a answer A'), {
      target: { value: 'Paris' },
    })
    // Answer B left empty → blank needs at least 2 answers.
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    attemptSave()

    expect(onSave).not.toHaveBeenCalled()
    expect(
      screen.getByText('Blank (a) needs at least 2 possible answers.')
    ).toBeInTheDocument()
  })

  it('rejects cloze when the prompt has no blank markers', async () => {
    const { onSave } = renderForm()

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'cloze' },
    })
    enterQuestion('What is the capital of France?')
    expect(screen.queryByText('Blank (a)')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    attemptSave()

    expect(onSave).not.toHaveBeenCalled()
    expect(
      screen.getByText('Add at least one blank marker such as (a) in the question text.')
    ).toBeInTheDocument()
  })

  it('requires at least two accepted answers for short_answer', () => {
    const { onSave } = renderForm()

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'short_answer' },
    })
    enterQuestion('Name H2O.')
    fireEvent.change(screen.getByLabelText('Accepted answer A'), {
      target: { value: 'water' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))

    attemptSave()

    expect(onSave).not.toHaveBeenCalled()
    expect(
      screen.getByText('Add at least 2 accepted answers (A, B, …).')
    ).toBeInTheDocument()
  })

  it('keeps accepted answers when switching between short_answer and cloze', () => {
    renderForm()

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'short_answer' },
    })
    fireEvent.change(screen.getByLabelText('Accepted answer A'), {
      target: { value: 'Paris' },
    })
    fireEvent.change(screen.getByLabelText('Accepted answer B'), {
      target: { value: 'paris' },
    })

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'cloze' },
    })

    expect(screen.getByLabelText('Blank a answer A')).toHaveValue('Paris')
    expect(screen.getByLabelText('Blank a answer B')).toHaveValue('paris')
  })

  it('keeps true/false options fixed and labels the preview as TRUE / FALSE', () => {
    renderForm()

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'tf' },
    })

    expect(screen.getByLabelText('Option A')).toHaveValue('True')
    expect(screen.getByLabelText('Option B')).toHaveValue('False')
    expect(screen.getByLabelText('Option A')).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: '+ Add option' })).not.toBeInTheDocument()
    expect(screen.getByText('TRUE / FALSE')).toBeInTheDocument()
  })

  it('resets to five blank options when leaving True/False for multiple choice', () => {
    renderForm()

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'tf' },
    })
    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'mc' },
    })

    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(5)
    expect(screen.getByLabelText('Option A')).toHaveValue('')
    expect(screen.getByLabelText('Option B')).toHaveValue('')
  })

  it('labels multi-select preview as MULTI-SELECT', () => {
    renderForm()

    fireEvent.change(screen.getByLabelText(/question type/i), {
      target: { value: 'ma' },
    })

    expect(screen.getByText('MULTI-SELECT')).toBeInTheDocument()
  })
})
