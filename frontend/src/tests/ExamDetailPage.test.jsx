import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Shows the full path+query so tests can assert exactly what the "Export
// Exam" header button navigated to, not just that some /exports route matched.
function ExportsPageStub () {
  const location = useLocation()
  return <p>Exports page opened: {location.pathname}{location.search}</p>
}

vi.mock('../api/client', () => ({
  bulkAttachExamQuestions: vi.fn(),
  deleteExam: vi.fn(),
  deleteExamQuestion: vi.fn(),
  duplicateExam: vi.fn(),
  downloadOriginalExport: vi.fn(),
  fetchAvailableExamQuestions: vi.fn(),
  fetchExamById: vi.fn(),
  fetchExamQuestions: vi.fn(),
  fetchQuestions: vi.fn(() => Promise.resolve({ data: [] })),
  getBackendErrorMessage: vi.fn((error, fallback) => {
    const detail = error?.response?.data?.detail
    if (typeof detail === 'string') return detail
    return fallback
  }),
  // Mirrors the real predicate, which client.test.js covers directly.
  isDuplicateExamTitleError: vi.fn((error) =>
    error?.response?.data?.detail === 'An exam with this title already exists for this Course Offering'),
  reorderExamQuestions: vi.fn(),
  unarchiveExam: vi.fn(),
  updateExam: vi.fn(),
  updateExamQuestion: vi.fn(),
  fetchExamConstructionConfig: vi.fn(() => Promise.resolve({
    data: {
      number_of_versions: 1,
      questions_per_exam: 0,
      shuffle_strategy: 'both',
      randomization_seed: null,
      difficulty_distribution: {},
    },
  })),
  fetchExamParameterHistory: vi.fn(() => Promise.resolve({ data: [] })),
  fetchExamPresets: vi.fn(() => Promise.resolve({ data: [] })),
  createExamPreset: vi.fn(() => Promise.resolve({ data: {} })),
  patchExamConstructionConfig: vi.fn(),
  generateExamRandomizationSeed: vi.fn(),
  fetchExamQuestionPools: vi.fn(() => Promise.resolve({ data: [] })),
  fetchPoolAvailability: vi.fn(() => Promise.resolve({ data: null })),
  linkExamQuestionPool: vi.fn(() => Promise.resolve({ data: {} })),
  unlinkExamQuestionPool: vi.fn(() => Promise.resolve({ data: {} })),
  saveExamConstructionConfig: vi.fn(() => Promise.resolve({ data: {} })),
  autoGenerateExamQuestions: vi.fn(),
  previewExamSelection: vi.fn(),
}))

// TA-only branches (canManageExam) need the role to be steerable per test.
// Defaults to an instructor who is DRAFT_EXAM's own creator, the ordinary
// case for every other test here.
const auth = vi.hoisted(() => ({
  current: { role: 'instructor', user: { user_id: 2 } },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => auth.current,
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(() => Promise.resolve({ data: [] })),
  fetchQuestionBank: vi.fn(),
}))

vi.mock('../api/variants', () => ({
  fetchVariants: vi.fn(() => Promise.resolve([])),
  generateVariants: vi.fn(),
}))

import {
  bulkAttachExamQuestions,
  deleteExam,
  deleteExamQuestion,
  duplicateExam,
  fetchAvailableExamQuestions,
  fetchExamById,
  fetchExamQuestionPools,
  fetchExamQuestions,
  fetchPoolAvailability,
  fetchQuestions,
  linkExamQuestionPool,
  reorderExamQuestions,
  unarchiveExam,
  unlinkExamQuestionPool,
  updateExam,
  updateExamQuestion,
} from '../api/client'
import { fetchQuestionBanks, fetchQuestionBank } from '../api/question_bank'
import ExamDetailPage from '../pages/ExamDetailPage'

const DRAFT_EXAM = {
  exam_id: 5,
  offering_id: 1,
  created_by_user_id: 2,
  exam_title: 'Midterm A',
  exam_date: '2030-01-15',
  instructions: null,
  total_marks: 1,
  status: 'draft',
  created_at: '2026-06-01T00:00:00Z',
  course_id: 3,
  course_name: 'Intro to CS',
  course_status: 'active',
  offering_section: 'A',
  offering_term: 'Fall',
  offering_year: 2026,
  offering_status: 'active',
}

const READY_EXAM = { ...DRAFT_EXAM, status: 'ready', variant_count: 1 }
const ANALYTICS_EXAM = { ...DRAFT_EXAM, status: 'analytics_available', variant_count: 1, can_view_analytics: true }

const BANK = { bank_id: 1, bank_name: 'Question1' }

const ATTACHED_QUESTION = {
  exam_question_id: 900,
  exam_id: 5,
  question_id: 10,
  question_number: 1,
  marks: 1,
  is_mandatory: false,
  question_text: 'Attached question',
  difficulty: 'easy',
  topic: 'loops',
  bank_id: 1,
  bank_name: 'Question1',
  status: 'active',
  answer_options: ['A', 'B'],
}

const SECOND_ATTACHED_QUESTION = {
  exam_question_id: 901,
  exam_id: 5,
  question_id: 12,
  question_number: 2,
  marks: 1,
  is_mandatory: false,
  question_text: 'Second attached question',
  difficulty: 'medium',
  topic: 'recursion',
  bank_id: 1,
  bank_name: 'Question1',
  status: 'active',
  answer_options: ['A', 'B'],
}

const THIRD_ATTACHED_QUESTION = {
  exam_question_id: 902,
  exam_id: 5,
  question_id: 13,
  question_number: 3,
  marks: 1,
  is_mandatory: false,
  question_text: 'Third attached question',
  difficulty: 'hard',
  topic: 'sorting',
  bank_id: 1,
  bank_name: 'Question1',
  status: 'active',
  answer_options: ['A', 'B'],
}

const AVAILABLE_QUESTION = {
  question_id: 11,
  bank_id: 1,
  bank_name: 'Question1',
  question_text: 'Available question',
  difficulty: 'medium',
  topic: 'arrays',
  status: 'active',
  option_count: 4,
  usage_count: 0,
}

function renderPage (initialPath = '/exams/5', locationState) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: initialPath, state: locationState }]}>
      <Routes>
        <Route path="/" element={<p>Course Details opened</p>} />
        <Route path="/exams/:examId" element={<ExamDetailPage />} />
        <Route path="/exams/:examId/results/upload" element={<p>Upload Results page opened</p>} />
        <Route path="/exams/:examId/analysis" element={<p>Analysis page opened</p>} />
        <Route path="/banks/:bankId" element={<p>Question bank opened</p>} />
        <Route path="/exports" element={<ExportsPageStub />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.current = { role: 'instructor', user: { user_id: 2 } }
  fetchExamById.mockResolvedValue({ data: DRAFT_EXAM })
  fetchAvailableExamQuestions.mockResolvedValue({ data: [AVAILABLE_QUESTION] })
  fetchExamQuestions.mockResolvedValue({ data: [ATTACHED_QUESTION] })
  fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
  fetchExamQuestionPools.mockResolvedValue({ data: [] })
  linkExamQuestionPool.mockResolvedValue({ data: {} })
  unlinkExamQuestionPool.mockResolvedValue({ data: {} })
  fetchQuestions.mockImplementation((bankId) => {
    const questions = [AVAILABLE_QUESTION, {
      ...AVAILABLE_QUESTION,
      question_id: 21,
      bank_id: 2,
      bank_name: 'Question2',
      question_text: 'Second bank question',
    }].filter(question => Number(question.bank_id) === Number(bankId))
    return Promise.resolve({ data: questions })
  })
  fetchPoolAvailability.mockResolvedValue({
    data: {
      capacity_by_difficulty: { easy: 0, medium: 0, hard: 0 },
      available_by_difficulty: { easy: 0, medium: 0, hard: 0 },
      required_by_difficulty: { easy: 0, medium: 0, hard: 0 },
      is_valid: true,
      warnings: [],
      errors: [],
    },
  })
  updateExam.mockResolvedValue({ data: DRAFT_EXAM })
  // Echoes back the row for whichever exam_question_id was actually
  // patched (like the real PATCH endpoint does), instead of always
  // returning ATTACHED_QUESTION's id — a mismatch here previously caused
  // a real component to render two rows keyed `900` because the response
  // for question 901's update looked like question 900's row.
  const attachedById = new Map(
    [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION, THIRD_ATTACHED_QUESTION].map(
      question => [question.exam_question_id, question]
    )
  )
  updateExamQuestion.mockImplementation((_examId, examQuestionId, payload) => Promise.resolve({
    data: { ...(attachedById.get(examQuestionId) || ATTACHED_QUESTION), exam_question_id: examQuestionId, ...payload },
  }))
  reorderExamQuestions.mockResolvedValue({ data: [] })
  // A freshly-attached row always gets a brand-new exam_question_id from
  // the real backend, so this must not collide with ATTACHED_QUESTION/
  // SECOND_ATTACHED_QUESTION/THIRD_ATTACHED_QUESTION (900-902) — a
  // colliding id here previously caused a real component to render two
  // rows keyed `901` whenever a test attached to an exam that already had
  // SECOND_ATTACHED_QUESTION (901) in place.
  bulkAttachExamQuestions.mockResolvedValue({
    data: [{ ...AVAILABLE_QUESTION, exam_question_id: 910, question_number: 2, marks: 1, is_mandatory: false, answer_options: [] }],
  })
  deleteExamQuestion.mockResolvedValue({})
  deleteExam.mockResolvedValue({})
})

function renderWithExamSwitcher () {
  return render(
    <MemoryRouter initialEntries={['/exams/5']}>
      <Link to="/exams/6">Go to exam 6</Link>
      <Routes>
        <Route path="/exams" element={<p>Exam management opened</p>} />
        <Route path="/exams/:examId" element={<ExamDetailPage />} />
        <Route path="/banks/:bankId" element={<p>Question bank opened</p>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('ExamDetailPage', () => {
  it('renders the exam title, breadcrumb, and status', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Midterm A Details' })).toBeInTheDocument()
    const breadcrumbLink = screen.getByRole('link', { name: 'Back to Course Details' })
    expect(breadcrumbLink).toBeInTheDocument()
    expect(breadcrumbLink).toHaveAttribute('href', '/?course=3')
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0)
  })

  it('shows a load error when the exam fetch fails', async () => {
    fetchExamById.mockRejectedValueOnce({
      response: { data: { detail: 'Exam not found' } },
    })
    renderPage()
    expect(await screen.findByText('Exam not found')).toBeInTheDocument()
  })

  it('prefills the metadata fields from the loaded exam', async () => {
    renderPage()

    expect(await screen.findByDisplayValue('Midterm A')).toBeInTheDocument()
    expect(screen.getByLabelText('Total Marks')).toHaveValue(1)
    expect(screen.getByDisplayValue('Intro to CS · Section A · Fall 2026')).toBeInTheDocument()
  })

  it('shows exam parameters as a compact button that expands the existing controls', async () => {
    renderPage()

    const trigger = await screen.findByRole('button', { name: 'Exam Parameters' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Save Changes' })).not.toBeInTheDocument()

    fireEvent.click(trigger)

    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('dialog', { name: 'Exam Parameters' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Parameters' }))
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument()
    expect(screen.getByLabelText('easy')).toBeInTheDocument()
    expect(screen.getAllByText('0 available')).toHaveLength(3)
  })

  it('does not show the redundant question action guide', async () => {
    renderPage()

    await screen.findByRole('button', { name: 'Select Question(s)' })
    expect(screen.queryByRole('note', { name: 'Question action guide' })).not.toBeInTheDocument()
  })

  it('saves edited metadata for a draft exam, then returns to Course Details', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.change(screen.getByLabelText('Exam Title'), {
      target: { value: 'Midterm A Updated' },
    })

    const saveButton = screen.getByRole('button', { name: 'Save & Exit' })
    expect(saveButton).toBeEnabled()
    fireEvent.click(saveButton)

    await waitFor(() => {
      expect(updateExam).toHaveBeenCalledWith('5', expect.objectContaining({
        exam_title: 'Midterm A Updated',
      }))
    })
    expect(await screen.findByText('Course Details opened')).toBeInTheDocument()
  })

  it('flags an archived course as soon as the title is edited, before Save is clicked', async () => {
    fetchExamById.mockResolvedValueOnce({ data: { ...DRAFT_EXAM, course_status: 'archived' } })
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.change(screen.getByLabelText('Exam Title'), {
      target: { value: 'Midterm A Updated' },
    })

    expect(await screen.findByText('Archived courses cannot be modified')).toBeInTheDocument()
    expect(updateExam).not.toHaveBeenCalled()
  })

  it('flags an archived course offering as soon as the title is edited, before Save is clicked', async () => {
    fetchExamById.mockResolvedValueOnce({ data: { ...DRAFT_EXAM, offering_status: 'archived' } })
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.change(screen.getByLabelText('Exam Title'), {
      target: { value: 'Midterm A Updated' },
    })

    expect(await screen.findByText('Archived course offerings cannot be modified')).toBeInTheDocument()
    expect(updateExam).not.toHaveBeenCalled()
  })

  it('flags disallowed characters as soon as they are typed, before Save is clicked', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    const input = screen.getByLabelText('Exam Title')
    fireEvent.change(input, { target: { value: 'Midterm ^&*() Exam' } })

    const description = document.getElementById(input.getAttribute('aria-describedby'))
    expect(description).toHaveTextContent('Remove these characters:')
    expect(description).toHaveTextContent('^')
    expect(description).toHaveTextContent('*')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(updateExam).not.toHaveBeenCalled()
  })

  it('clears the disallowed-character message as soon as the offending characters are removed', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    const input = screen.getByLabelText('Exam Title')
    fireEvent.change(input, { target: { value: 'Midterm ^&*() Exam' } })
    await screen.findByText('Remove these characters:')

    fireEvent.change(input, { target: { value: 'Midterm &() Exam' } })

    expect(screen.queryByText('Remove these characters:')).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('edits the front page on a draft exam through the same modal used on ready/analytics-available exams', async () => {
    fetchExamById.mockResolvedValueOnce({ data: { ...DRAFT_EXAM, instructions: '<p>Answer every question.</p>' } })
    updateExam.mockResolvedValueOnce({ data: { ...DRAFT_EXAM, instructions: '<p>Answer every question.</p>' } })
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    // No plain Instructions textarea on a draft any more -- same read-only
    // front-page trigger as every other status.
    expect(screen.queryByLabelText('Instructions')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview Exam' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit exam front page' }))
    // Typing into the rich-text editor isn't reliably simulatable under
    // jsdom (see RichTextEditor.test.jsx) -- this covers the modal opening
    // pre-filled with the exam's saved content and the save round trip,
    // not new keystrokes.
    const editor = await screen.findByLabelText('Instructions to Students')
    expect(editor).toHaveTextContent('Answer every question.')
    fireEvent.click(screen.getByRole('button', { name: 'Save Front Page' }))

    await waitFor(() => {
      expect(updateExam).toHaveBeenCalledWith('5', {
        instructions: '<p>Answer every question.</p>',
        standard_rules: null,
        integrity_statement: null,
      })
    })
  })

  it('lets the backend decide whether a draft title can be reused', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.change(screen.getByLabelText('Exam Title'), {
      target: { value: 'Archived Midterm' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save & Exit' }))

    await waitFor(() => {
      expect(updateExam).toHaveBeenCalledWith('5', expect.objectContaining({
        exam_title: 'Archived Midterm',
      }))
    })
    expect(screen.queryByText(/title already exists/i)).not.toBeInTheDocument()
  })

  it('surfaces the backend duplicate-title response on the title field itself', async () => {
    updateExam.mockRejectedValueOnce({
      response: { data: { detail: 'An exam with this title already exists for this Course Offering' } },
    })
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    const input = screen.getByLabelText('Exam Title')
    fireEvent.change(input, { target: { value: 'Duplicate title' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save & Exit' }))

    expect(await screen.findByText('An exam with this title already exists for this Course Offering')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const description = document.getElementById(input.getAttribute('aria-describedby'))
    expect(description).toHaveTextContent('An exam with this title already exists for this Course Offering')
  })

  it('retires the duplicate-title message once the title is edited', async () => {
    updateExam.mockRejectedValueOnce({
      response: { data: { detail: 'An exam with this title already exists for this Course Offering' } },
    })
    renderPage()
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    const input = screen.getByLabelText('Exam Title')
    fireEvent.change(input, { target: { value: 'Duplicate title' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save & Exit' }))
    await screen.findByText('An exam with this title already exists for this Course Offering')

    fireEvent.change(input, { target: { value: 'Duplicate title 2' } })

    expect(screen.queryByText(/title already exists/i)).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('disables metadata editing once the exam is finalized', async () => {
    fetchExamById.mockResolvedValue({ data: READY_EXAM })
    renderPage()

    await screen.findByRole('heading', { name: 'Midterm A Details' })
    expect(screen.getByLabelText('Exam Title')).toBeDisabled()
    // Instructions is no longer an input once the exam leaves draft -- it's
    // the read-only front-page preview, editable only through its own modal.
    expect(screen.queryByLabelText('Instructions')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview Original Exam' })).toBeInTheDocument()
    // Save & Exit / Delete Draft & Exit only apply to drafts -- a finalized
    // exam's header row doesn't render them, and the metadata panel no
    // longer duplicates them.
    expect(screen.queryByRole('button', { name: 'Save & Exit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Draft & Exit' })).not.toBeInTheDocument()
  })

  it('edits the front page from its modal on a ready exam', async () => {
    const readyExamWithInstructions = { ...READY_EXAM, instructions: '<p>Updated instructions.</p>' }
    fetchExamById.mockResolvedValue({ data: readyExamWithInstructions })
    updateExam.mockResolvedValueOnce({ data: readyExamWithInstructions })
    renderPage()

    await screen.findByRole('heading', { name: 'Midterm A Details' })
    fireEvent.click(screen.getByRole('button', { name: 'Edit exam front page' }))

    const editor = await screen.findByLabelText('Instructions to Students')
    expect(editor).toHaveTextContent('Updated instructions.')
    fireEvent.click(screen.getByRole('button', { name: 'Save Front Page' }))

    await waitFor(() => {
      expect(updateExam).toHaveBeenCalledWith('5', {
        instructions: '<p>Updated instructions.</p>',
        standard_rules: null,
        integrity_statement: null,
      })
    })
  })

  it('shows exactly one Delete Draft & Exit and one Save & Exit for a draft exam, in the top-right header row', async () => {
    renderPage('/exams/5')
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    // Previously duplicated in both the metadata panel and the top-right
    // header row -- the metadata panel's copy was removed since it's a
    // dead ringer for the header row's.
    expect(screen.getAllByRole('button', { name: 'Delete Draft & Exit' }).length).toBe(1)
    expect(screen.getAllByRole('button', { name: 'Save & Exit' }).length).toBe(1)
    expect(screen.queryByRole('button', { name: 'Discard Changes' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Save & Continue Later/ })).not.toBeInTheDocument()
  })

  it('deletes the exam and returns to Course Details when Delete Draft & Exit is clicked', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    renderPage('/exams/5')
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.click(screen.getByRole('button', { name: 'Delete Draft & Exit' }))

    await waitFor(() => expect(deleteExam).toHaveBeenCalledWith('5'))
    expect(await screen.findByText('Course Details opened')).toBeInTheDocument()
  })

  it('does not delete the exam when Delete Draft & Exit is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderPage('/exams/5')
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.click(screen.getByRole('button', { name: 'Delete Draft & Exit' }))

    expect(deleteExam).not.toHaveBeenCalled()
  })

  it('leaves a draft persisted when the user navigates away via the breadcrumb instead of Delete Draft & Exit', async () => {
    renderPage('/exams/5')
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.click(screen.getByRole('link', { name: 'Back to Course Details' }))

    expect(await screen.findByText('Course Details opened')).toBeInTheDocument()
    expect(deleteExam).not.toHaveBeenCalled()
  })

  it('saves dirty metadata then returns to Course Details on Save & Exit', async () => {
    renderPage('/exams/5')
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.change(screen.getByLabelText('Exam Title'), {
      target: { value: 'Untitled Exam Renamed' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save & Exit' }))

    await waitFor(() => {
      expect(updateExam).toHaveBeenCalledWith('5', expect.objectContaining({
        exam_title: 'Untitled Exam Renamed',
      }))
    })
    expect(await screen.findByText('Course Details opened')).toBeInTheDocument()
  })

  it('returns to Course Details without saving when nothing changed', async () => {
    renderPage('/exams/5')
    await screen.findByRole('heading', { name: 'Midterm A Details' })

    fireEvent.click(screen.getByRole('button', { name: 'Save & Exit' }))

    expect(await screen.findByText('Course Details opened')).toBeInTheDocument()
    expect(updateExam).not.toHaveBeenCalled()
  })

  it('persists unsaved question mark edits before returning to Course Details on Save & Exit', async () => {
    renderPage('/exams/5')
    await screen.findByRole('heading', { name: 'Midterm A Details' })
    await screen.findByText('Attached question')

    const row = screen.getByText('Attached question').closest('tr')
    const marksInput = within(row).getByDisplayValue('1')
    fireEvent.change(marksInput, { target: { value: '5' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save & Exit' }))

    await waitFor(() => {
      expect(updateExamQuestion).toHaveBeenCalledWith('5', 900, {
        marks: 5,
        is_mandatory: false,
        is_excluded: false,
      })
    })
    expect(await screen.findByText('Course Details opened')).toBeInTheDocument()
  })

  it('surfaces a partial-save error on autosave instead of silently discarding successfully-saved edits', async () => {
    // Mirrors handleBulkRemoveQuestions' allSettled behavior: one failed
    // updateExamQuestion call must not prevent the others' server-confirmed
    // success from being reflected locally.
    fetchExamQuestions.mockResolvedValue({
      data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION],
    })
    renderPage()

    await screen.findByText('Attached question')
    await screen.findByText('Second attached question')

    const firstRow = screen.getByText('Attached question').closest('tr')
    fireEvent.change(within(firstRow).getByDisplayValue('1'), { target: { value: '5' } })

    const secondRow = screen.getByText('Second attached question').closest('tr')
    fireEvent.change(within(secondRow).getByDisplayValue('1'), { target: { value: '7' } })

    updateExamQuestion.mockImplementation((_examId, examQuestionId, payload) => {
      if (examQuestionId === 901) return Promise.reject(new Error('boom'))
      return Promise.resolve({ data: { ...ATTACHED_QUESTION, ...payload } })
    })

    // No Save Draft button anymore -- both edits autosave together once the
    // debounce settles.
    await waitFor(() => {
      expect(updateExamQuestion).toHaveBeenCalledWith('5', 900, {
        marks: 5,
        is_mandatory: false,
        is_excluded: false,
      })
      expect(updateExamQuestion).toHaveBeenCalledWith('5', 901, {
        marks: 7,
        is_mandatory: false,
        is_excluded: false,
      })
    }, { timeout: 2000 })

    expect(await screen.findByText('1 of 2 questions could not be saved.')).toBeInTheDocument()
    expect(updateExam).not.toHaveBeenCalled()
  })

  it('keeps included questions numbered contiguously from 1 when a middle question is excluded', async () => {
    fetchExamQuestions.mockResolvedValue({
      data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION, THIRD_ATTACHED_QUESTION],
    })
    renderPage()

    await screen.findByText('Attached question')
    await screen.findByText('Second attached question')
    await screen.findByText('Third attached question')

    const middleRow = screen.getByText('Second attached question').closest('tr')
    fireEvent.click(within(middleRow).getByRole('button', { name: 'Exclude this question' }))

    // No Save Draft button anymore -- the exclude edit autosaves on its own.
    await waitFor(() => {
      expect(reorderExamQuestions).toHaveBeenCalledWith('5', {
        questions: [
          { exam_question_id: 900, question_number: 1 },
          { exam_question_id: 901, question_number: 3 },
          { exam_question_id: 902, question_number: 2 },
        ],
      })
    }, { timeout: 2000 })
    expect(updateExamQuestion).toHaveBeenCalledWith('5', 901, {
      marks: 1,
      is_mandatory: false,
      is_excluded: true,
    })
  })

  it('has no separate Select all mandatory control -- the header Select All toggle plus the bulk Mandatory toggle cover it', async () => {
    fetchExamQuestions.mockResolvedValue({
      data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION],
    })
    renderPage()

    await screen.findByText('Attached question')
    await screen.findByText('Second attached question')

    expect(screen.queryByRole('checkbox', { name: 'Select all mandatory' })).not.toBeInTheDocument()

    const selectAllAttached = screen.getByRole('checkbox', { name: 'Select all attached questions' })
    expect(selectAllAttached.closest('label')).toHaveTextContent('Select All')
    fireEvent.click(selectAllAttached)
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Mandatory' }))

    const firstRow = screen.getByText('Attached question').closest('tr')
    const secondRow = screen.getByText('Second attached question').closest('tr')
    expect(within(firstRow).getByRole('checkbox', { name: 'Mark Attached question mandatory' })).toBeChecked()
    expect(within(secondRow).getByRole('checkbox', { name: 'Mark Second attached question mandatory' })).toBeChecked()
  })

  it('clears the attached multi-selection when the table header row is clicked', async () => {
    fetchExamQuestions.mockResolvedValue({
      data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION],
    })
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByText('Attached question'))
    fireEvent.click(screen.getByText('Second attached question'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByText('Question'))

    expect(screen.queryByText('2 selected')).not.toBeInTheDocument()
  })

  it('removes a multi-selected group of questions immediately, without a confirmation prompt, and shows no success banner', async () => {
    fetchExamQuestions.mockResolvedValue({
      data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION],
    })
    const confirmSpy = vi.fn(() => true)
    vi.stubGlobal('confirm', confirmSpy)
    renderPage()

    await screen.findByText('Attached question')
    await screen.findByText('Second attached question')
    fireEvent.click(screen.getByText('Attached question'))
    fireEvent.click(screen.getByText('Second attached question'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    // The bulk actions bar's "Remove" renders before each row's own
    // per-row "Remove" icon button, so it's the first match.
    const [bulkRemoveButton] = screen.getAllByRole('button', { name: 'Remove' })
    fireEvent.click(bulkRemoveButton)

    expect(confirmSpy).not.toHaveBeenCalled()

    await waitFor(() => {
      expect(deleteExamQuestion).toHaveBeenCalledWith('5', 900)
      expect(deleteExamQuestion).toHaveBeenCalledWith('5', 901)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('clears the attached multi-selection when clicking whitespace inside the panel but outside the table', async () => {
    fetchExamQuestions.mockResolvedValue({
      data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION],
    })
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByText('Attached question'))
    fireEvent.click(screen.getByText('Second attached question'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('heading', { level: 3, name: 'Edit question bank' }))

    expect(screen.queryByText('2 selected')).not.toBeInTheDocument()
  })

  it('does not clear the selection when interacting with the bulk actions bar itself', async () => {
    fetchExamQuestions.mockResolvedValue({
      data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION],
    })
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByText('Attached question'))
    fireEvent.click(screen.getByText('Second attached question'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('checkbox', { name: 'Mandatory' }))

    expect(screen.getByText('2 selected')).toBeInTheDocument()
  })

  it('cycles Original/Mandatory/Excluded On Top display order without renumbering', async () => {
    fetchExamQuestions.mockResolvedValue({
      data: [
        ATTACHED_QUESTION,
        { ...SECOND_ATTACHED_QUESTION, is_mandatory: true },
        { ...THIRD_ATTACHED_QUESTION, is_excluded: true },
      ],
    })
    renderPage()

    await screen.findByText('Attached question')
    const rowsInOrder = () => screen.getAllByRole('row').slice(1).map(row => row.textContent)

    // Original Order is unaffected until the toggle is cycled.
    let texts = rowsInOrder()
    expect(texts[0]).toContain('Attached question')
    expect(texts[1]).toContain('Second attached question')
    expect(texts[2]).toContain('Third attached question')

    fireEvent.click(screen.getByRole('button', { name: 'Original Order' }))

    texts = rowsInOrder()
    expect(texts[0]).toContain('Second attached question') // mandatory — surfaces first
    expect(texts[1]).toContain('Attached question')
    expect(texts[2]).toContain('Third attached question')

    fireEvent.click(screen.getByRole('button', { name: 'Mandatory On Top' }))

    texts = rowsInOrder()
    expect(texts[0]).toContain('Third attached question') // excluded — surfaces first
    expect(texts[1]).toContain('Attached question')
    expect(texts[2]).toContain('Second attached question')

    fireEvent.click(screen.getByRole('button', { name: 'Excluded On Top' }))
    expect(screen.getByRole('button', { name: 'Original Order' })).toBeInTheDocument()

    // Toggling is purely a display change — nothing is saved.
    expect(reorderExamQuestions).not.toHaveBeenCalled()
    expect(updateExamQuestion).not.toHaveBeenCalled()
  })

  it('shows the question bank picker and lists its attached and available questions', async () => {
    renderPage()

    await screen.findByRole('heading', { name: 'Midterm A Details' })

    expect(await screen.findByText('Attached question')).toBeInTheDocument()
    expect(screen.getByText('Available question')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Select Question\(s\)/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('tab', { name: 'Manual Selection' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows addable bank questions in the table instead of the bank total count', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [{ ...BANK, question_count: 5 }] })
    renderPage()

    await screen.findByRole('heading', { name: 'Midterm A Details' })

    expect(await screen.findByText('Available question')).toBeInTheDocument()
    expect(screen.queryByText('5 questions available')).not.toBeInTheDocument()
  })

  it('lets the user clear a pending question-bank selection', async () => {
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByRole('button', { name: 'Clear selected question bank' }))

    expect(await screen.findByText('Choose a question bank above to see its questions.')).toBeInTheDocument()
    expect(screen.queryByText('Attached question')).not.toBeInTheDocument()
  })

  it('previews a question bank in a popover without blocking the rest of the page', async () => {
    fetchQuestionBank.mockResolvedValue({
      data: { bank_id: 1, bank_name: 'Question1', description: 'A bank', question_count: 2 },
    })
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByRole('button', { name: 'Open question bank list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preview Question1' }))

    expect(await screen.findByText('A bank')).toBeInTheDocument()
    // The rest of the page (e.g. the metadata form) must stay interactive —
    // no full-page blocking backdrop like the old Modal-based preview had.
    expect(screen.getByLabelText('Exam Title')).toBeEnabled()
    expect(screen.queryByRole('presentation')).not.toBeInTheDocument()
  })

  it('surfaces the backend error detail when a bank preview fails to load', async () => {
    fetchQuestionBank.mockRejectedValue({ response: { data: { detail: 'Bank preview unavailable' } } })
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByRole('button', { name: 'Open question bank list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preview Question1' }))

    expect(await screen.findByText('Bank preview unavailable')).toBeInTheDocument()
  })

  it("shows an available question's marks, the same way its labels already show, before it's added", async () => {
    fetchAvailableExamQuestions.mockResolvedValue({
      data: [{ ...AVAILABLE_QUESTION, points: 3 }],
    })
    renderPage()

    const row = await screen.findByText('Available question').then(el => el.closest('tr'))
    expect(within(row).getByText('3')).toBeInTheDocument()
  })

  it("shows a dash for an available question's marks when it has no points set", async () => {
    renderPage()

    const row = await screen.findByText('Available question').then(el => el.closest('tr'))
    // Marks is the 6th cell (order, question, difficulty, labels, options,
    // marks); Labels (4th) is also a dash here, so scope by column position.
    const cells = within(row).getAllByRole('cell')
    expect(cells[5]).toHaveTextContent('—')
  })

  it('adds an available question to the exam', async () => {
    renderPage()

    const addButton = await screen.findByRole('button', { name: 'Add Available question' })
    fireEvent.click(addButton)

    await waitFor(() => {
      expect(bulkAttachExamQuestions).toHaveBeenCalledWith('5', {
        questions: [{ question_id: 11, question_number: 2, is_mandatory: false }],
      })
    })
  })

  it('selects multiple available questions and adds them together', async () => {
    const secondAvailable = { ...AVAILABLE_QUESTION, question_id: 21, question_text: 'Second available question' }
    fetchAvailableExamQuestions.mockResolvedValue({ data: [AVAILABLE_QUESTION, secondAvailable] })
    bulkAttachExamQuestions.mockResolvedValue({
      data: [
        { ...AVAILABLE_QUESTION, exam_question_id: 901, question_number: 2, marks: 1, is_mandatory: false, answer_options: [] },
        { ...secondAvailable, exam_question_id: 902, question_number: 3, marks: 1, is_mandatory: false, answer_options: [] },
      ],
    })

    renderPage()

    await screen.findByText('Available question')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all available' }))

    const addSelectedButton = screen.getByRole('button', { name: 'Add Selected (2)' })
    expect(addSelectedButton).toBeEnabled()
    fireEvent.click(addSelectedButton)

    await waitFor(() => {
      expect(bulkAttachExamQuestions).toHaveBeenCalledWith('5', {
        questions: [
          { question_id: 11, question_number: 2, is_mandatory: false },
          { question_id: 21, question_number: 3, is_mandatory: false },
        ],
      })
    })
  })

  it('drops an individually-added question from the pending selection so the Add Selected count stays accurate', async () => {
    const secondAvailable = { ...AVAILABLE_QUESTION, question_id: 21, question_text: 'Second available question' }
    fetchAvailableExamQuestions.mockResolvedValue({ data: [AVAILABLE_QUESTION, secondAvailable] })

    renderPage()

    await screen.findByText('Second available question')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Available question' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Second available question' }))
    expect(screen.getByRole('button', { name: 'Add Selected (2)' })).toBeInTheDocument()

    // Add the first one individually via its own + button, bypassing the
    // batch flow entirely. (Its text still appears afterward — it's now an
    // attached row rather than an available one — so wait on its
    // available-row checkbox disappearing instead.)
    fireEvent.click(screen.getByRole('button', { name: 'Add Available question' }))

    await waitFor(() => {
      expect(screen.queryByRole('checkbox', { name: 'Select Available question' })).not.toBeInTheDocument()
    })

    // The now-attached question's id must no longer inflate the pending
    // selection count, and the still-available one remains selected.
    expect(screen.getByRole('button', { name: 'Add Selected (1)' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Second available question' })).toBeChecked()
  })

  it('keeps the pending selection after a failed batch add instead of clearing it', async () => {
    const secondAvailable = { ...AVAILABLE_QUESTION, question_id: 21, question_text: 'Second available question' }
    fetchAvailableExamQuestions.mockResolvedValue({ data: [AVAILABLE_QUESTION, secondAvailable] })
    bulkAttachExamQuestions.mockRejectedValue({ response: { data: { detail: 'Add failed' } } })

    renderPage()

    await screen.findByText('Second available question')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all available' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Selected (2)' }))

    expect(await screen.findByText('Add failed')).toBeInTheDocument()

    // The failed attempt must not have silently discarded the selection —
    // the instructor shouldn't have to re-select the same questions.
    expect(screen.getByRole('button', { name: 'Add Selected (2)' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Available question' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select Second available question' })).toBeChecked()
  })

  it('auto-syncs total marks to the exam when a question is added, with no manual edit path', async () => {
    renderPage()

    // Total Marks has no manual save/cancel affordance — it's a read-only,
    // disabled field that only ever changes via the autosync below.
    expect(await screen.findByLabelText('Total Marks')).toBeDisabled()

    const addButton = await screen.findByRole('button', { name: 'Add Available question' })
    fireEvent.click(addButton)

    // DRAFT_EXAM.total_marks is 1; adding the second question (also 1 mark)
    // brings the attached sum to 2, so total_marks should sync without the
    // user having to open the metadata form and save it manually.
    await waitFor(() => {
      expect(updateExam).toHaveBeenCalledWith('5', { total_marks: 2 })
    })
    expect(await screen.findByText('Auto-saved')).toBeInTheDocument()
  })

  it('surfaces a Total Marks sync failure with a retry action, and recovers once retried', async () => {
    updateExam.mockImplementation((_id, payload) => {
      if (Object.prototype.hasOwnProperty.call(payload, 'total_marks')) {
        return Promise.reject({ response: { data: { detail: 'Sync failed' } } })
      }
      return Promise.resolve({ data: DRAFT_EXAM })
    })

    renderPage()

    const addButton = await screen.findByRole('button', { name: 'Add Available question' })
    fireEvent.click(addButton)

    expect(await screen.findByText('Sync failed')).toBeInTheDocument()
    expect(screen.queryByText('Auto-saved')).not.toBeInTheDocument()

    updateExam.mockResolvedValue({ data: { ...DRAFT_EXAM, total_marks: 2 } })
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => {
      expect(screen.queryByText('Sync failed')).not.toBeInTheDocument()
    })
    expect(await screen.findByText('Auto-saved')).toBeInTheDocument()
  })

  it('defers the Total Marks sync when another question already has an unsaved mark edit', async () => {
    fetchExamQuestions.mockResolvedValue({ data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION] })
    renderPage()

    const secondRow = await screen.findByText('Second attached question').then(el => el.closest('tr'))
    const marksInput = within(secondRow).getByDisplayValue('1')
    fireEvent.change(marksInput, { target: { value: '9' } })

    updateExam.mockClear()
    const addButton = await screen.findByRole('button', { name: 'Add Available question' })
    fireEvent.click(addButton)

    await waitFor(() => {
      expect(bulkAttachExamQuestions).toHaveBeenCalled()
    })
    // Syncing now would persist a total computed from the second question's
    // unsaved "9", while its actually-saved marks value is still 1 — so the
    // sync must be deferred until that edit's own autosave persists it first.
    expect(updateExam).not.toHaveBeenCalled()
  })

  it('resets transient UI state (error banner) when navigating to a different exam', async () => {
    fetchExamById.mockImplementation(examId => Promise.resolve({
      data: examId === '6' ? { ...DRAFT_EXAM, exam_id: 6, exam_title: 'Second Exam' } : DRAFT_EXAM,
    }))

    renderWithExamSwitcher()

    const titleInput = await screen.findByLabelText('Exam Title')
    fireEvent.change(titleInput, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save & Exit' }))
    expect(await screen.findByText('Exam title is required.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Go to exam 6' }))

    expect(await screen.findByRole('heading', { name: 'Second Exam Details' })).toBeInTheDocument()
    expect(screen.queryByText('Exam title is required.')).not.toBeInTheDocument()
  })

  it('does not leak the previous course\'s selected bank when navigating to an exam in a different course', async () => {
    const OTHER_BANK = { bank_id: 99, bank_name: 'Other Course Bank' }
    fetchExamById.mockImplementation(examId => Promise.resolve({
      data: examId === '6' ? { ...DRAFT_EXAM, exam_id: 6, exam_title: 'Second Exam', course_id: 4 } : DRAFT_EXAM,
    }))
    fetchQuestionBanks.mockImplementation(courseId =>
      Promise.resolve({ data: courseId === 4 ? [OTHER_BANK] : [BANK] })
    )
    fetchExamQuestions.mockImplementation(examId =>
      Promise.resolve({ data: examId === '6' ? [] : [ATTACHED_QUESTION] })
    )
    fetchAvailableExamQuestions.mockImplementation(examId =>
      Promise.resolve({ data: examId === '6' ? [] : [AVAILABLE_QUESTION] })
    )

    renderWithExamSwitcher()

    await screen.findByText('Attached question')
    expect(await screen.findByRole('heading', { level: 3, name: 'Edit question bank' })).toBeInTheDocument()
    expect(screen.getByText('Question1', { selector: '._triggerValue_d6f77d, [class*="triggerValue"]' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Go to exam 6' }))

    await screen.findByRole('heading', { name: 'Second Exam Details' })

    // The new exam's own course's bank must end up selected — not a
    // leaked reference to the previous exam's course/bank.
    expect(await screen.findByRole('heading', { level: 3, name: 'Edit question bank' })).toBeInTheDocument()
    expect(await screen.findByText('Other Course Bank', { selector: '[class*="triggerValue"]' })).toBeInTheDocument()
    expect(screen.queryByText('Question1', { selector: '[class*="triggerValue"]' })).not.toBeInTheDocument()
  })

  it('navigates to the specific question in its bank when "View in question bank" is clicked', async () => {
    renderPage()

    await screen.findByText('Attached question')
    const link = screen.getByRole('link', { name: 'View in question bank' })
    expect(link).toHaveAttribute('href', '/banks/1?question=10')

    fireEvent.click(link)

    expect(await screen.findByText('Question bank opened')).toBeInTheDocument()
  })

  it('removes an attached question immediately when Remove is clicked, without a confirmation prompt', async () => {
    const confirmSpy = vi.fn(() => true)
    vi.stubGlobal('confirm', confirmSpy)
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(confirmSpy).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(deleteExamQuestion).toHaveBeenCalledWith('5', 900)
    })
    // No success banner at the top of the page for a removal -- unlike
    // adding a question, which still shows one.
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps an unsaved mark edit on another question after removing a question', async () => {
    fetchExamQuestions.mockResolvedValue({ data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION] })
    vi.stubGlobal('confirm', vi.fn(() => true))
    renderPage()

    await screen.findByText('Attached question')
    await screen.findByText('Second attached question')

    const secondRow = screen.getByText('Second attached question').closest('tr')
    const secondMarksInput = within(secondRow).getByDisplayValue('1')
    fireEvent.change(secondMarksInput, { target: { value: '7' } })
    expect(secondMarksInput).toHaveValue(7)

    const firstRow = screen.getByText('Attached question').closest('tr')
    fireEvent.click(within(firstRow).getByRole('button', { name: 'Remove' }))

    await waitFor(() => {
      expect(deleteExamQuestion).toHaveBeenCalledWith('5', 900)
    })

    // The removed question moves back to the available pool (no longer
    // has a marks input), while the removal must not have refetched server
    // state and wiped out the unsaved mark edit on the remaining question.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add Attached question' })).toBeInTheDocument()
    })
    const survivingRow = screen.getByText('Second attached question').closest('tr')
    expect(within(survivingRow).getByDisplayValue('7')).toBeInTheDocument()
    expect(fetchExamQuestions).toHaveBeenCalledTimes(1)
  })

  it('lets a question be added back right after removing another, before the removal has autosaved', async () => {
    // Regression test: removing a question locally compacts the surviving
    // rows' displayed question_number (e.g. #1, #3 -> #1, #2) without
    // persisting that renumbering to the backend until the pending edit
    // autosaves. Adding a question from the local (compacted) max would then
    // send a question_number the backend still has assigned to a different,
    // untouched row (#3 in this example), which the backend rejects with a
    // 409 conflict -- forcing an unwanted wait on that autosave first. The
    // fix assigns new question_numbers from a counter that only ever
    // increases, independent of local display compaction.
    fetchExamQuestions.mockResolvedValue({
      data: [ATTACHED_QUESTION, SECOND_ATTACHED_QUESTION, THIRD_ATTACHED_QUESTION],
    })
    vi.stubGlobal('confirm', vi.fn(() => true))
    bulkAttachExamQuestions.mockResolvedValue({
      data: [{ ...AVAILABLE_QUESTION, exam_question_id: 903, question_number: 4, marks: 1, is_mandatory: false, answer_options: [] }],
    })
    renderPage()

    await screen.findByText('Attached question')
    await screen.findByText('Second attached question')
    await screen.findByText('Third attached question')

    const middleRow = screen.getByText('Second attached question').closest('tr')
    fireEvent.click(within(middleRow).getByRole('button', { name: 'Remove' }))

    await waitFor(() => {
      expect(deleteExamQuestion).toHaveBeenCalledWith('5', 901)
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add Second attached question' })).toBeInTheDocument()
    })

    const addButton = await screen.findByRole('button', { name: 'Add Available question' })
    fireEvent.click(addButton)

    await waitFor(() => {
      expect(bulkAttachExamQuestions).toHaveBeenCalledWith('5', {
        questions: [{ question_id: 11, question_number: 4, is_mandatory: false }],
      })
    })
  })

  it('switches to the auto-generation panel when the Auto-generation tab is clicked on a draft exam', async () => {
    renderPage()

    await screen.findByRole('heading', { name: 'Midterm A Details' })
    const manualTab = screen.getByRole('tab', { name: 'Manual Selection' })
    const generateTab = screen.getByRole('tab', { name: 'Auto-generation' })
    expect(generateTab).not.toHaveAttribute('aria-disabled')
    expect(manualTab).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(generateTab)

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Auto-generation' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tab', { name: 'Manual Selection' })).toHaveAttribute('aria-selected', 'false')
    })
    expect(screen.getByText('Attached question')).not.toBeVisible()
    expect(
      await screen.findByRole('heading', { name: 'Generation Configuration' })
    ).toBeInTheDocument()
  }, 10000)

  it('warns in auto-generation when re-selecting a question bank that is already linked', async () => {
    const SECOND_BANK = { bank_id: 2, bank_name: 'Question2' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK, SECOND_BANK] })
    fetchExamQuestionPools.mockResolvedValue({
      data: [
        { pool_id: 71, bank_id: 1, bank_name: 'Question1' },
        { pool_id: 72, bank_id: 2, bank_name: 'Question2' },
      ],
    })
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByRole('tab', { name: 'Auto-generation' }))
    await screen.findByRole('heading', { name: 'Generation Configuration' })

    fireEvent.click(screen.getByRole('button', { name: 'Open question bank list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Question2 Linked' }))
    fireEvent.click(screen.getByRole('button', { name: 'Question1 Linked' }))

    expect(
      await screen.findByText(/Question1 is already linked\. Its questions are already in the question pool\./i)
    ).toBeInTheDocument()
  })

  it('uses the same clear control to unlink a bank while using auto-generation', async () => {
    let bankLinked = true
    fetchExamQuestionPools.mockImplementation(() => Promise.resolve({
      data: bankLinked ? [{ pool_id: 71, bank_id: 1, bank_name: 'Question1' }] : [],
    }))
    unlinkExamQuestionPool.mockImplementation(() => {
      bankLinked = false
      return Promise.resolve({ data: {} })
    })
    fetchExamQuestions.mockImplementation(() => Promise.resolve({
      data: bankLinked ? [ATTACHED_QUESTION] : [],
    }))
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByRole('tab', { name: 'Auto-generation' }))
    await screen.findByRole('heading', { name: 'Generation Configuration' })

    fireEvent.click(screen.getAllByRole('button', { name: 'Unlink Question1' })[0])

    await waitFor(() => {
      expect(unlinkExamQuestionPool).toHaveBeenCalledWith('5', 71)
    })
    await waitFor(() => expect(fetchExamQuestions).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Choose a question bank above to configure auto-generation.')).toBeVisible()
    fireEvent.click(screen.getByRole('tab', { name: 'Manual Selection' }))
    await waitFor(() => expect(screen.queryByText('Attached question')).not.toBeInTheDocument())
    expect(updateExam).toHaveBeenCalledWith('5', { total_marks: 0 })
  })

  it('links an additional bank in Manual Selection without unlinking already-linked banks', async () => {
    const SECOND_BANK = { bank_id: 2, bank_name: 'Question2' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK, SECOND_BANK] })
    let pools = [{ pool_id: 71, bank_id: 1, bank_name: 'Question1' }]
    fetchExamQuestionPools.mockImplementation(() => Promise.resolve({ data: pools }))
    linkExamQuestionPool.mockImplementation((_examId, payload) => {
      pools = [
        ...pools,
        { pool_id: 72, bank_id: payload.bank_id, bank_name: 'Question2' },
      ]
      return Promise.resolve({ data: {} })
    })

    renderPage()

    await screen.findByText('Attached question')
    expect(screen.getByLabelText('Linked question banks')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open question bank list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Question2' }))

    await waitFor(() => {
      expect(linkExamQuestionPool).toHaveBeenCalledWith('5', { bank_id: 2 })
    })
    expect(unlinkExamQuestionPool).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: 'Question2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Question1' })).toBeInTheDocument()
  })

  it('keeps sibling banks linked when switching the Manual Selection viewing bank', async () => {
    const SECOND_BANK = { bank_id: 2, bank_name: 'Question2' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK, SECOND_BANK] })
    fetchExamQuestionPools.mockResolvedValue({
      data: [
        { pool_id: 71, bank_id: 1, bank_name: 'Question1' },
        { pool_id: 72, bank_id: 2, bank_name: 'Question2' },
      ],
    })

    renderPage()

    await screen.findByLabelText('Linked question banks')
    fireEvent.click(screen.getByRole('button', { name: 'Question2' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: 'Edit question bank' })).toBeInTheDocument()
    })
    expect(linkExamQuestionPool).not.toHaveBeenCalled()
    expect(unlinkExamQuestionPool).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Question1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Question2' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('filters the question pool by linked-bank chips and unions multiple selections', async () => {
    const SECOND_BANK = { bank_id: 2, bank_name: 'Question2' }
    const secondAvailable = {
      ...AVAILABLE_QUESTION,
      question_id: 21,
      bank_id: 2,
      bank_name: 'Question2',
      question_text: 'Second bank question',
    }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK, SECOND_BANK] })
    fetchExamQuestionPools.mockResolvedValue({
      data: [
        { pool_id: 71, bank_id: 1, bank_name: 'Question1' },
        { pool_id: 72, bank_id: 2, bank_name: 'Question2' },
      ],
    })
    fetchAvailableExamQuestions.mockResolvedValue({
      data: [AVAILABLE_QUESTION, secondAvailable],
    })

    renderPage()

    expect(await screen.findByText('Available question')).toBeInTheDocument()
    expect(screen.getByText('Second bank question')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Question1' }))
    expect(await screen.findByText('Available question')).toBeInTheDocument()
    expect(screen.queryByText('Second bank question')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Question2' }))
    expect(await screen.findByText('Second bank question')).toBeInTheDocument()
    expect(screen.getByText('Available question')).toBeInTheDocument()
  })

  it('selects another linked bank after unlinking the currently viewed one', async () => {
    const SECOND_BANK = { bank_id: 2, bank_name: 'Question2' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK, SECOND_BANK] })
    let pools = [
      { pool_id: 71, bank_id: 1, bank_name: 'Question1' },
      { pool_id: 72, bank_id: 2, bank_name: 'Question2' },
    ]
    fetchExamQuestionPools.mockImplementation(() => Promise.resolve({ data: pools }))
    unlinkExamQuestionPool.mockImplementation(() => {
      pools = pools.filter(pool => pool.bank_id !== 1)
      return Promise.resolve({ data: {} })
    })

    renderPage()

    const linkedRow = await screen.findByLabelText('Linked question banks')
    fireEvent.click(within(linkedRow).getByRole('button', { name: 'Unlink Question1' }))

    await waitFor(() => {
      expect(unlinkExamQuestionPool).toHaveBeenCalledWith('5', 71)
    })
    expect(await screen.findByRole('button', { name: 'Question2' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Question1' })).not.toBeInTheDocument()
  })

  it('confirms before unlinking a bank that would exclude mandatory questions', async () => {
    const confirmSpy = vi.fn(() => true)
    vi.stubGlobal('confirm', confirmSpy)
    let bankLinked = true
    fetchExamQuestionPools.mockImplementation(() => Promise.resolve({
      data: bankLinked ? [{ pool_id: 71, bank_id: 1, bank_name: 'Question1' }] : [],
    }))
    unlinkExamQuestionPool
      .mockRejectedValueOnce({
        response: {
          data: {
            detail: { conflict: { easy: 1, medium: 0, hard: 0 } },
          },
        },
      })
      .mockImplementationOnce(() => {
        bankLinked = false
        return Promise.resolve({ data: {} })
      })
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getAllByRole('button', { name: 'Unlink Question1' })[0])

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledWith(
        'Unlinking this question bank will exclude 1 mandatory question from the exam. Continue?'
      )
      expect(unlinkExamQuestionPool).toHaveBeenNthCalledWith(1, '5', 71)
      expect(unlinkExamQuestionPool).toHaveBeenNthCalledWith(2, '5', 71, true)
    })
  })

  it('requires acknowledgement before marking ready from the preview modal', async () => {
    updateExam.mockResolvedValue({ data: READY_EXAM })
    renderPage()

    await screen.findByText('Attached question')

    const readyButton = screen.getByRole('button', { name: 'Mark as ready' })
    expect(readyButton).toBeEnabled()
    fireEvent.click(readyButton)

    const dialog = await screen.findByRole('dialog')
    const confirmButton = within(dialog).getByRole('button', { name: 'Finalize Exam' })
    expect(confirmButton).toBeDisabled()

    fireEvent.click(within(dialog).getByRole('checkbox', {
      name: /reviewed this exam and understand/i,
    }))
    expect(confirmButton).toBeEnabled()

    fireEvent.click(confirmButton)

    await waitFor(() => {
      expect(updateExam).toHaveBeenCalledWith('5', { status: 'ready' })
    })
  })

  it('explains why Mark as ready is blocked when clicked with no questions attached, instead of doing nothing', async () => {
    fetchExamQuestions.mockResolvedValue({ data: [] })
    fetchAvailableExamQuestions.mockResolvedValue({ data: [] })
    renderPage()

    const readyButton = await screen.findByRole('button', { name: 'Mark as ready' })
    expect(readyButton).toBeEnabled()
    expect(readyButton).toHaveAttribute('aria-disabled', 'true')

    fireEvent.click(readyButton)

    expect(await screen.findByText('Add at least 1 question to the exam.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(updateExam).not.toHaveBeenCalled()
  })

  it('does not retry saving (or show a validation error) once the last attached question is removed from a draft', async () => {
    renderPage()
    await screen.findByText('Attached question')

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    // The removed question reappears in Available Questions (still "Attached
    // question" as text, just relocated) -- deleteExamQuestion actually
    // firing is what confirms the removal itself went through.
    await waitFor(() => expect(deleteExamQuestion).toHaveBeenCalled())

    // The old bug retried a save every ~800ms forever (each attempt 422ing
    // on an empty questions list), flashing a validation error on and off.
    // Give it a couple of debounce cycles' worth of time and confirm it
    // never fires.
    await new Promise((resolve) => setTimeout(resolve, 1800))
    expect(reorderExamQuestions).not.toHaveBeenCalled()
    expect(screen.queryByText(/List should have at least 1 item/i)).not.toBeInTheDocument()
  })

  it('keeps the Course Details breadcrumb link valid after marking ready, even though PATCH /exams/{id} omits course_id/offering fields', async () => {
    // Mirrors the real backend: PATCH responds with the narrower ExamResponse
    // schema (no course_id/course_name/offering_*), unlike the GET response
    // this page loaded from. A prior bug replaced local exam state wholesale
    // with this response, wiping those fields and breaking the breadcrumb.
    updateExam.mockResolvedValue({
      data: {
        exam_id: 5,
        offering_id: 1,
        created_by_user_id: 2,
        exam_title: 'Midterm A',
        exam_date: '2030-01-15',
        instructions: null,
        total_marks: 1,
        status: 'ready',
        created_at: '2026-06-01T00:00:00Z',
      },
    })
    renderPage()

    await screen.findByText('Attached question')
    fireEvent.click(screen.getByRole('button', { name: 'Mark as ready' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('checkbox', {
      name: /reviewed this exam and understand/i,
    }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Finalize Exam' }))

    await screen.findByText('Exam marked as ready. Variant generation is now available.')

    const breadcrumbLink = screen.getByRole('link', { name: 'Back to Course Details' })
    expect(breadcrumbLink).toHaveAttribute('href', '/?course=3')
  })

  it('locks question editing and shows the variant panel once ready', async () => {
    fetchExamById.mockResolvedValue({ data: READY_EXAM })
    renderPage()

    expect(await screen.findByRole('button', { name: 'Exam Variants' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Select Your Questions' })).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Generate Variants' })).toBeEnabled()
  })

  describe('header action row', () => {
    it('shows Duplicate, Archive, Export, and Mark as ready for a draft exam', async () => {
      renderPage()

      await screen.findByRole('heading', { name: 'Midterm A Details' })
      expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Export Exam' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Mark as ready' })).toBeInTheDocument()
    })

    it.each(['draft', 'ready', 'analytics_available'])(
      'Export Exam opens an inline popover to download the original exam, without navigating, on a %s exam',
      async (status) => {
        fetchExamById.mockResolvedValue({ data: { ...DRAFT_EXAM, status } })
        renderPage()
        await screen.findByRole('heading', { name: 'Midterm A Details' })

        fireEvent.click(screen.getByRole('button', { name: 'Export Exam' }))

        expect(
          await screen.findByRole('button', { name: /Download Original Exam/ })
        ).toBeInTheDocument()
        expect(screen.queryByText(/Exports page opened/)).not.toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'Midterm A Details' })).toBeInTheDocument()
      }
    )

    it('duplicates a draft exam immediately, navigates to the new draft, and shows a success banner', async () => {
      duplicateExam.mockResolvedValue({ data: { exam_id: 42 } })
      fetchExamById.mockImplementation((id) => Promise.resolve({
        data: { ...DRAFT_EXAM, exam_id: Number(id) },
      }))
      renderPage()

      await screen.findByRole('heading', { name: 'Midterm A Details' })
      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

      await waitFor(() => {
        expect(duplicateExam).toHaveBeenCalledWith('5', { keep_variants: false })
      })
      await waitFor(() => {
        expect(fetchExamById).toHaveBeenCalledWith('42')
      })

      expect(await screen.findByRole('status')).toHaveTextContent('Exam duplicated successfully!')
    })

    it('shows a Keep/Discard Variants dialog when duplicating a ready exam', async () => {
      fetchExamById.mockResolvedValue({ data: READY_EXAM })
      duplicateExam.mockResolvedValue({ data: { exam_id: 42 } })
      renderPage()

      await screen.findByRole('heading', { name: 'Midterm A Details' })
      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

      const dialog = await screen.findByRole('dialog', { name: 'Duplicate Exam' })
      expect(duplicateExam).not.toHaveBeenCalled()

      fireEvent.click(within(dialog).getByRole('button', { name: 'Keep Variants' }))
      await waitFor(() => {
        expect(duplicateExam).toHaveBeenCalledWith('5', { keep_variants: true })
      })
    })

    it('archives the exam after confirmation', async () => {
      vi.stubGlobal('confirm', vi.fn(() => true))
      updateExam.mockResolvedValue({ data: { ...DRAFT_EXAM, status: 'archived' } })
      renderPage()

      await screen.findByRole('heading', { name: 'Midterm A Details' })
      fireEvent.click(screen.getByRole('button', { name: 'Archive' }))

      expect(window.confirm).toHaveBeenCalledWith('Archive this exam?')
      await waitFor(() => {
        expect(updateExam).toHaveBeenCalledWith('5', { status: 'archived' })
      })
      expect(await screen.findByText('Exam archived successfully.')).toBeInTheDocument()
    })

    it('does not archive the exam when confirmation is declined', async () => {
      vi.stubGlobal('confirm', vi.fn(() => false))
      renderPage()

      await screen.findByRole('heading', { name: 'Midterm A Details' })
      fireEvent.click(screen.getByRole('button', { name: 'Archive' }))

      expect(updateExam).not.toHaveBeenCalled()
    })

    // An archived exam swaps Archive for Unarchive. Whether that Unarchive is
    // usable depends on the same rule the backend enforces: anyone with course
    // access may restore it, whatever the offering's state, and only an
    // archived course blocks it outright.
    const ARCHIVED_EXAM = { ...DRAFT_EXAM, status: 'archived' }

    it('replaces Archive with Unarchive for an archived exam', async () => {
      fetchExamById.mockResolvedValue({ data: ARCHIVED_EXAM })
      renderPage()

      expect(await screen.findByRole('button', { name: 'Unarchive' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
    })

    it('unarchives the exam and reports success', async () => {
      fetchExamById.mockResolvedValue({ data: ARCHIVED_EXAM })
      unarchiveExam.mockResolvedValue({ data: { ...DRAFT_EXAM, status: 'draft' } })
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Unarchive' }))

      await waitFor(() => {
        expect(unarchiveExam).toHaveBeenCalledWith('5')
      })
      expect(await screen.findByText('Exam unarchived successfully.')).toBeInTheDocument()
    })

    it('enables Unarchive for an exam whose offering is archived, whoever created it', async () => {
      fetchExamById.mockResolvedValue({
        data: { ...ARCHIVED_EXAM, offering_status: 'archived', created_by_user_id: 99 },
      })
      renderPage()

      expect(await screen.findByRole('button', { name: 'Unarchive' })).toBeEnabled()
    })

    it('disables Unarchive for another instructor\'s exam in an active offering', async () => {
      fetchExamById.mockResolvedValue({
        data: {
          ...ARCHIVED_EXAM,
          created_by_user_id: 99,
          offering_status: 'active',
        },
      })
      renderPage()

      const button = await screen.findByRole('button', {
        name: 'Only the creating instructor can unarchive this exam',
      })
      expect(button).toBeDisabled()
      expect(unarchiveExam).not.toHaveBeenCalled()
    })

    it('disables Unarchive when the course itself is archived', async () => {
      fetchExamById.mockResolvedValue({
        data: { ...ARCHIVED_EXAM, course_status: 'archived' },
      })
      renderPage()

      const button = await screen.findByRole('button', {
        name: 'Course is archived — unarchive the course first',
      })
      expect(button).toBeDisabled()
    })

    it('shows Upload Results alongside Generate Variants and Export Variants for a ready exam, and navigates to the upload page', async () => {
      fetchExamById.mockResolvedValue({ data: READY_EXAM })
      renderPage()

      expect(await screen.findByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Export Variants' })).toBeInTheDocument()
      const uploadButton = screen.getByRole('button', { name: 'Upload Results' })
      fireEvent.click(uploadButton)

      expect(await screen.findByText('Upload Results page opened')).toBeInTheDocument()
    })

    it('shows View Analytics alongside Export Variants for an exam with analytics available, and navigates to the analysis page', async () => {
      fetchExamById.mockResolvedValue({ data: ANALYTICS_EXAM })
      renderPage()

      expect(screen.queryByRole('button', { name: 'Generate Variants' })).not.toBeInTheDocument()
      expect(await screen.findByRole('button', { name: 'Export Variants' })).toBeInTheDocument()
      const viewAnalyticsButton = screen.getByRole('button', { name: 'View Analytics' })
      fireEvent.click(viewAnalyticsButton)

      expect(await screen.findByText('Analysis page opened')).toBeInTheDocument()
    })
  })
  describe('manually graded questions', () => {
    /**
     * Short answer and fill in the blank have no lettered choices, so the
     * column that normally opens a choices popover shows the question's type
     * instead of "0 options". Checked on both lists: the badge was originally
     * only added to the available one.
     */
    const MANUAL_ATTACHED = {
      ...ATTACHED_QUESTION,
      question_text: 'Explain photosynthesis.',
      question_type: 'short_answer',
      answer_options: [],
    }

    const MANUAL_AVAILABLE = {
      ...AVAILABLE_QUESTION,
      question_id: 77,
      question_text: 'Water freezes at (a).',
      question_type: 'cloze',
      option_count: 0,
    }

    it('shows the type instead of a choice count on an attached question', async () => {
      fetchExamQuestions.mockResolvedValue({ data: [MANUAL_ATTACHED] })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      expect(await screen.findByText('Short answer')).toBeInTheDocument()
      expect(screen.queryByText('0 options')).not.toBeInTheDocument()
    })

    it('shows the type instead of a choice count on an available question', async () => {
      fetchExamQuestions.mockResolvedValue({ data: [] })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [MANUAL_AVAILABLE] })

      renderPage()

      expect(await screen.findByText('Fill in the blank')).toBeInTheDocument()
      expect(screen.queryByText('0 options')).not.toBeInTheDocument()
    })

    it('still shows a choice count for a lettered question', async () => {
      fetchExamQuestions.mockResolvedValue({
        data: [{ ...ATTACHED_QUESTION, question_type: 'mc' }],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      expect(await screen.findByText('2 options')).toBeInTheDocument()
    })
  })
  describe('answer choices popover', () => {
    /**
     * Question detail is only fetchable a bank at a time, but the attached list
     * mixes every bank linked to the exam. It used to hold only the bank
     * selected in the dropdown, so opening the choices for a question attached
     * from any other bank showed "Loading answer choices..." forever with
     * nothing on its way.
     */
    const OTHER_BANK_ATTACHED = {
      ...ATTACHED_QUESTION,
      exam_question_id: 950,
      question_id: 21,
      bank_id: 2,
      bank_name: 'Question2',
      question_text: 'Second bank question',
      question_type: 'mc',
      answer_options: ['A', 'B'],
    }

    beforeEach(() => {
      fetchExamQuestionPools.mockResolvedValue({
        data: [
          { pool_id: 71, bank_id: 1, bank_name: 'Question1' },
          { pool_id: 72, bank_id: 2, bank_name: 'Question2' },
        ],
      })
    })

    it('loads the choices for a question attached from another bank', async () => {
      fetchExamQuestions.mockResolvedValue({ data: [OTHER_BANK_ATTACHED] })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })
      fetchQuestions.mockImplementation((bankId) =>
        Promise.resolve({
          data: Number(bankId) === 2
            ? [{
                question_id: 21,
                question_text: 'Second bank question',
                answer_options: [
                  {
                    answer_option_id: 5,
                    default_label: 'A',
                    option_text: 'Choice from bank two',
                    is_correct: true,
                    is_displayed: true,
                  },
                ],
              }]
            : [],
        })
      )

      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: '2 options' }))

      expect(await screen.findByText('Choice from bank two')).toBeInTheDocument()
      expect(screen.queryByText('Loading answer choices...')).not.toBeInTheDocument()
    })

    it('says so when the choices cannot be loaded', async () => {
      fetchExamQuestions.mockResolvedValue({ data: [OTHER_BANK_ATTACHED] })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })
      fetchQuestions.mockImplementation((bankId) =>
        Number(bankId) === 2
          ? Promise.reject(new Error('boom'))
          : Promise.resolve({ data: [] })
      )

      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: '2 options' }))

      expect(await screen.findByText('Unable to load answer choices.')).toBeInTheDocument()
    })

    it('does not mix hidden accepted answers into a lettered choice list', async () => {
      /**
       * The bank detail carries both kinds of row. A question with real choices
       * lists those; its hidden rows are not options a student picked between.
       */
      fetchExamQuestions.mockResolvedValue({
        data: [{ ...OTHER_BANK_ATTACHED, question_type: 'mc' }],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })
      fetchQuestions.mockImplementation((bankId) =>
        Promise.resolve({
          data: Number(bankId) === 2
            ? [{
                question_id: 21,
                question_text: 'Second bank question',
                answer_options: [
                  {
                    answer_option_id: 5,
                    default_label: 'A',
                    option_text: 'A real choice',
                    is_correct: false,
                    is_displayed: true,
                  },
                  {
                    answer_option_id: 6,
                    default_label: 'B',
                    option_text: 'A hidden accepted answer',
                    is_correct: true,
                    is_displayed: false,
                  },
                ],
              }]
            : [],
        })
      )

      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: '2 options' }))

      expect(await screen.findByText('A real choice')).toBeInTheDocument()
      expect(screen.queryByText('A hidden accepted answer')).not.toBeInTheDocument()
    })

    it("lists a hand-graded question's accepted answers, grouped by blank", async () => {
      /**
       * These stay reachable from the exam builder: they are the standard the
       * question will be marked against. Shown as accepted answers rather than
       * as "A. Paris  Correct", which reads as a multiple choice question whose
       * every option is correct.
       */
      fetchExamQuestions.mockResolvedValue({
        data: [{
          ...OTHER_BANK_ATTACHED,
          question_type: 'cloze',
          question_text: 'Water freezes at (a) and boils at (b).',
          answer_options: [],
        }],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })
      fetchQuestions.mockImplementation((bankId) =>
        Promise.resolve({
          data: Number(bankId) === 2
            ? [{
                question_id: 21,
                question_text: 'Water freezes at (a) and boils at (b).',
                answer_options: [
                  { answer_option_id: 1, option_text: '0C', blank_key: 'a', is_correct: true, is_displayed: false },
                  { answer_option_id: 2, option_text: 'zero', blank_key: 'a', is_correct: true, is_displayed: false },
                  { answer_option_id: 3, option_text: '100C', blank_key: 'b', is_correct: true, is_displayed: false },
                ],
              }]
            : [],
        })
      )

      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Fill in the blank' }))

      expect(await screen.findByText('Accepted answers')).toBeInTheDocument()
      expect(screen.getByText('Blank (a)')).toBeInTheDocument()
      expect(screen.getByText('0C, zero')).toBeInTheDocument()
      expect(screen.getByText('Blank (b)')).toBeInTheDocument()
      expect(screen.getByText('100C')).toBeInTheDocument()
      // Not presented as lettered choices.
      expect(screen.queryByText('Correct')).not.toBeInTheDocument()
    })
  })
  describe('archived questions on a draft', () => {
    /**
     * A question archived in its bank after being attached stays on the exam:
     * dropping an instructor's selection behind their back would be worse. It
     * does block finalization, so the row has to say so rather than leaving
     * them to work it out from the finalize error.
     */
    it('marks an attached question that has been archived', async () => {
      fetchExamQuestions.mockResolvedValue({
        data: [{ ...ATTACHED_QUESTION, status: 'archived' }],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      expect(await screen.findByText('Archived')).toBeInTheDocument()
      expect(screen.getByText('Attached question')).toBeInTheDocument()
    })

    it('says nothing for an ordinary attached question', async () => {
      fetchExamQuestions.mockResolvedValue({ data: [ATTACHED_QUESTION] })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      await screen.findByText('Attached question')
      expect(screen.queryByText('Archived')).not.toBeInTheDocument()
    })
  })
  describe('duplicate question text', () => {
    /**
     * Reusing a question is allowed, so this only marks the row -- nothing is
     * blocked. The mark goes where the instructor has to act: normally the
     * later addition, but the archived one when an archived duplicate is
     * involved, since that row also blocks finalization.
     */
    const FIRST = {
      ...ATTACHED_QUESTION,
      exam_question_id: 900,
      question_number: 1,
      question_text: 'Explain photosynthesis.',
    }
    const SECOND = {
      ...ATTACHED_QUESTION,
      exam_question_id: 901,
      question_number: 2,
      question_text: 'Explain photosynthesis.',
    }

    it('marks the later of two questions sharing their text', async () => {
      fetchExamQuestions.mockResolvedValue({ data: [FIRST, SECOND] })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      const marks = await screen.findAllByRole('img', { name: 'Same question text as Q1' })
      expect(marks).toHaveLength(1)
      // Nothing on the earlier question.
      expect(
        screen.queryByRole('img', { name: 'Same question text as Q2' })
      ).not.toBeInTheDocument()
    })

    it('moves the mark to an archived duplicate instead', async () => {
      fetchExamQuestions.mockResolvedValue({
        data: [{ ...FIRST, status: 'archived' }, SECOND],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      expect(
        await screen.findByRole('img', { name: 'Same question text as Q2' })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('img', { name: 'Same question text as Q1' })
      ).not.toBeInTheDocument()
    })

    it('marks nothing when no two questions share their text', async () => {
      fetchExamQuestions.mockResolvedValue({
        data: [FIRST, { ...SECOND, question_text: 'Something else entirely.' }],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      await screen.findByText('Explain photosynthesis.')
      expect(screen.queryByRole('img', { name: /Same question text/ })).not.toBeInTheDocument()
    })

    it('selects every warned row at once, so they can be bulk handled', async () => {
      fetchExamQuestions.mockResolvedValue({ data: [FIRST, SECOND] })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      const selectAll = await screen.findByLabelText('Select all warning')
      fireEvent.click(selectAll)

      // The bulk actions operate on the attached selection, so the warned row
      // being selected is what makes Exclude/Remove reachable in one go.
      expect(await screen.findByText('1 selected')).toBeInTheDocument()

      fireEvent.click(selectAll)
      expect(screen.queryByText('1 selected')).not.toBeInTheDocument()
    })

    it('offers no warning selector when nothing is warned', async () => {
      fetchExamQuestions.mockResolvedValue({
        data: [FIRST, { ...SECOND, question_text: 'Something else entirely.' }],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      await screen.findByText('Explain photosynthesis.')
      expect(screen.queryByLabelText('Select all warning')).not.toBeInTheDocument()
    })

    it('renumbers the hover text after a question is removed', async () => {
      /**
       * Removing a question renumbers the rest, so a warning naming "Q1" would
       * otherwise keep pointing at a number that has moved. Derived from the
       * current attached questions rather than captured when the duplicate was
       * added.
       */
      const THIRD = {
        ...ATTACHED_QUESTION,
        exam_question_id: 899,
        question_number: 1,
        question_text: 'A question that is about to be removed.',
      }

      fetchExamQuestions.mockResolvedValue({
        data: [
          THIRD,
          { ...FIRST, question_number: 2 },
          { ...SECOND, question_number: 3 },
        ],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      expect(
        await screen.findByRole('img', { name: 'Same question text as Q2' })
      ).toBeInTheDocument()

      const rows = screen.getAllByRole('row')
      const removableRow = rows.find(row =>
        row.textContent.includes('A question that is about to be removed.')
      )
      fireEvent.click(within(removableRow).getByRole('button', { name: 'Remove' }))

      // The surviving duplicate is now Q1, so the warning has to say so.
      expect(
        await screen.findByRole('img', { name: 'Same question text as Q1' })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('img', { name: 'Same question text as Q2' })
      ).not.toBeInTheDocument()
    })

    it('names every question a duplicate collides with', async () => {
      fetchExamQuestions.mockResolvedValue({
        data: [
          { ...FIRST, status: 'archived' },
          SECOND,
          { ...SECOND, exam_question_id: 902, question_number: 3 },
        ],
      })
      fetchAvailableExamQuestions.mockResolvedValue({ data: [] })

      renderPage()

      expect(
        await screen.findByRole('img', { name: 'Same question text as Q2, Q3' })
      ).toBeInTheDocument()
    })
  })
})
