import React from 'react'
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import QuestionBanksOverview from '../pages/QuestionBanksOverview'
import { fetchCourses, fetchCourseOfferings } from '../api/courses'
import {
  fetchQuestionBanks,
  updateBankStatus,
  fetchOfferingBanks,
  assignBankToOffering,
  removeBankFromOffering,
  createQuestionBank,
  importQuestionBank,
} from '../api/question_bank'
import {
  fetchQuestions,
  downloadQuestionBankExport,
  downloadQuestionBankExportBulk,
} from '../api/client'

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
  updateBankStatus: vi.fn(),
  fetchOfferingBanks: vi.fn(),
  assignBankToOffering: vi.fn(),
  removeBankFromOffering: vi.fn(),
  createQuestionBank: vi.fn(),
  importQuestionBank: vi.fn(),
}))

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client')
  return {
    ...actual,
    fetchQuestions: vi.fn(),
    downloadQuestionBankExport: vi.fn(),
    downloadQuestionBankExportBulk: vi.fn(),
  }
})

const COURSES = [
  { course_id: 1, course_name: 'Capstone Project', course_code: 'COSC499', status: 'active' },
  { course_id: 2, course_name: 'Data Structures', course_code: 'COSC211', status: 'active' },
]

const BANKS_1 = [
  { bank_id: 10, bank_name: 'Midterm Bank', question_count: 5, status: 'active' },
  { bank_id: 11, bank_name: 'Final Bank', question_count: 8, status: 'active' },
]

const BANKS_2 = [
  { bank_id: 20, bank_name: 'Quiz Bank', question_count: 3, status: 'active' },
]

function BankDetailStub() {
  const [searchParams] = useSearchParams()
  return (
    <>
      <h1>Bank Detail</h1>
      <p>Course {searchParams.get('courseId')}</p>
    </>
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/question-banks']}>
      <Routes>
        <Route path="/question-banks" element={<QuestionBanksOverview />} />
        <Route path="/banks/:bankId" element={<BankDetailStub />} />
      </Routes>
    </MemoryRouter>
  )
}

function getIndex() {
  return screen.getByRole('navigation', { name: /courses and question banks index/i })
}

beforeEach(() => {
  vi.clearAllMocks()
  // The view-mode toggle persists to localStorage so it survives a real
  // reload; clear it between tests so one test's view choice can't leak
  // into the next (jsdom's localStorage is shared across tests in a file).
  window.localStorage.clear()
  fetchCourses.mockResolvedValue({ data: COURSES })
  fetchQuestionBanks.mockImplementation((courseId) =>
    Promise.resolve({ data: courseId === 1 ? BANKS_1 : BANKS_2 })
  )
  updateBankStatus.mockResolvedValue({ data: {} })
  fetchCourseOfferings.mockResolvedValue({ data: [] })
  fetchOfferingBanks.mockResolvedValue([])
  assignBankToOffering.mockResolvedValue({})
  removeBankFromOffering.mockResolvedValue({})
  createQuestionBank.mockResolvedValue({ data: {} })
  importQuestionBank.mockResolvedValue({
    bank_id: 99, bank_name: 'Imported Bank', question_count: 1, skipped: [],
  })
  fetchQuestions.mockResolvedValue({
    data: [{ question_id: 1, answer_options: [{ is_correct: true }, { is_correct: false }] }],
  })
  downloadQuestionBankExport.mockResolvedValue()
  downloadQuestionBankExportBulk.mockResolvedValue()
})

// The default workspace is now a single flat table across every course
// (no more per-course sections): a bank's name is plain text inside its
// row, the whole row navigates on click, and every action beyond "Open"
// lives behind that row's "More actions" (⋮) menu.
function getRow (bankName) {
  return screen.getByText(bankName).closest('tr')
}

async function openRowMenu (user, row) {
  await user.click(within(row).getByRole('button', { name: 'More actions' }))
}

async function expandIndexCourse (user, courseName) {
  await user.click(within(getIndex()).getByRole('button', { name: `Expand ${courseName}` }))
}

describe('QuestionBanksOverview', () => {
  it('renders every bank in one flat table across all courses', async () => {
    renderPage()

    expect(await screen.findByText('Midterm Bank')).toBeInTheDocument()
    expect(screen.getByText('Final Bank')).toBeInTheDocument()
    expect(screen.getByText('Quiz Bank')).toBeInTheDocument()
    // Table view (the default) has no per-course headings — course identity
    // shows up per-row in the Course / Offering column instead.
    expect(getRow('Midterm Bank').textContent).toContain('COSC499')
    expect(getRow('Quiz Bank').textContent).toContain('COSC211')
  })

  it('shows a collapsible index of courses and banks, open by default, with courses collapsed until expanded', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    expect(getIndex()).toBeInTheDocument()
    expect(within(getIndex()).queryByRole('button', { name: 'Midterm Bank' })).not.toBeInTheDocument()

    await expandIndexCourse(user, 'Capstone Project')
    expect(within(getIndex()).getByRole('button', { name: 'Midterm Bank' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /hide index/i }))
    expect(screen.queryByRole('navigation', { name: /courses and question banks index/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /courses/i }))
    expect(await screen.findByRole('navigation', { name: /courses and question banks index/i })).toBeInTheDocument()
  })

  it('clicking a bank in the index scrolls its row into view', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    await expandIndexCourse(user, 'Data Structures')
    await user.click(within(getIndex()).getByRole('button', { name: 'Quiz Bank' }))

    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled())
    expect(scrollIntoView.mock.instances[0].id).toBe('bank-card-20')
  })

  it('searching the index filters courses and banks by name', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    await user.type(screen.getByLabelText('Search course index'), 'quiz')

    // A match auto-expands its course and hides non-matching courses.
    expect(within(getIndex()).getByRole('button', { name: 'Quiz Bank' })).toBeInTheDocument()
    expect(within(getIndex()).queryByText('Capstone Project')).not.toBeInTheDocument()
  })

  it('clicking a course in the index toggles the Course filter', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    await user.click(within(getIndex()).getByRole('button', { name: 'Capstone Project' }))

    expect(screen.queryByText('Quiz Bank')).not.toBeInTheDocument()
    expect(screen.getByText('Midterm Bank')).toBeInTheDocument()

    // Clicking the same course again clears the filter.
    await user.click(within(getIndex()).getByRole('button', { name: 'Capstone Project' }))
    expect(screen.getByText('Quiz Bank')).toBeInTheDocument()
  })

  it('the whole row is clickable and navigates to the bank detail page, passing the course id', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    // Click the row itself, not just the name text, to prove the entire
    // row is a click target (not only the name), matching every other
    // clickable list/card on the platform.
    await user.click(getRow('Midterm Bank'))

    expect(await screen.findByRole('heading', { name: 'Bank Detail' })).toBeInTheDocument()
    expect(screen.getByText('Course 1')).toBeInTheDocument()
  })

  it('archives an active bank via its row menu without navigating to it', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    const row = getRow('Midterm Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Archive Bank' }))

    await waitFor(() => {
      expect(updateBankStatus).toHaveBeenCalledWith(10, 1, 'archived')
    })

    expect(await within(row).findByText('Archived')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Bank Detail' })).not.toBeInTheDocument()
  })

  it('shows an archived bank when the Archived filter is applied, and it can be reactivated', async () => {
    const user = userEvent.setup()
    fetchQuestionBanks.mockImplementation((courseId) =>
      Promise.resolve({
        data: courseId === 1 ? [{ ...BANKS_1[0], status: 'archived' }] : BANKS_2,
      })
    )
    renderPage()
    await screen.findByText('Quiz Bank')

    await user.click(screen.getByRole('button', { name: /^Status/ }))
    await user.click(screen.getByRole('menuitemradio', { name: 'Archived' }))

    expect(screen.getByText('Midterm Bank')).toBeInTheDocument()
    expect(screen.queryByText('Quiz Bank')).not.toBeInTheDocument()

    const row = getRow('Midterm Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Activate Bank' }))

    await waitFor(() => {
      expect(updateBankStatus).toHaveBeenCalledWith(10, 1, 'active')
    })
  })

  it('shows a backend error message when the status update fails', async () => {
    const user = userEvent.setup()
    updateBankStatus.mockRejectedValue({
      response: { data: { detail: 'Cannot archive a bank used by a finalized exam.' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    const row = getRow('Midterm Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Archive Bank' }))

    expect(
      await screen.findByText('Cannot archive a bank used by a finalized exam.')
    ).toBeInTheDocument()
  })

  it('the Course filter narrows the flat list to one course', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    await user.click(screen.getByRole('button', { name: /^Course/ }))
    await user.click(screen.getByRole('menuitemradio', { name: /Data Structures/ }))

    expect(screen.queryByText('Midterm Bank')).not.toBeInTheDocument()
    expect(screen.getByText('Quiz Bank')).toBeInTheDocument()
  })

  it('search matches on course name in addition to bank name', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    await user.type(screen.getByLabelText('Search question banks'), 'Data Structures')

    expect(screen.queryByText('Midterm Bank')).not.toBeInTheDocument()
    expect(screen.getByText('Quiz Bank')).toBeInTheDocument()
  })

  it('toggles between Table and Card view, preserving the underlying data', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    expect(screen.getByRole('button', { name: '▦ Table' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: '⊞ Cards' }))

    // No longer a table row — the same bank now renders as a card.
    expect(document.querySelector('tr')).not.toBeInTheDocument()
    expect(screen.getByText('Midterm Bank')).toBeInTheDocument()
    expect(screen.getByText('Final Bank')).toBeInTheDocument()
  })

  it('entering Select mode reveals the same click/shift-click multi-select used for questions, and can bulk-archive', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    // Selection UI is hidden until the user opts in.
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getByText(/click, shift-click, or drag/i)).toBeInTheDocument()

    // Clicking a row in Select mode toggles selection instead of navigating.
    await user.click(getRow('Midterm Bank'))
    await user.click(getRow('Final Bank'))
    expect(screen.queryByRole('heading', { name: 'Bank Detail' })).not.toBeInTheDocument()
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Archive' }))

    await waitFor(() => {
      expect(updateBankStatus).toHaveBeenCalledWith(10, 1, 'archived')
      expect(updateBankStatus).toHaveBeenCalledWith(11, 1, 'archived')
    })

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
  })
})

describe('QuestionBanksOverview offering grouping', () => {
  const OFFERING_FALL = { offering_id: 100, term: 'Fall', year: 2026, section: 'A', status: 'active' }

  beforeEach(() => {
    fetchCourseOfferings.mockImplementation((courseId) =>
      Promise.resolve({ data: Number(courseId) === 1 ? [OFFERING_FALL] : [] })
    )
    fetchOfferingBanks.mockImplementation((offeringId) =>
      Promise.resolve(Number(offeringId) === 100 ? [BANKS_1[0]] : [])
    )
  })

  it('shows the assigned offering (or Unassigned) in the Course / Offering column', async () => {
    renderPage()
    await screen.findByText('Midterm Bank')

    expect(getRow('Midterm Bank').textContent).toContain('Fall 2026 · Section A')
    expect(getRow('Final Bank').textContent).toContain('Unassigned')
  })

  it('offers "Assign to Offering" on unassigned rows and "Switch Offering" on assigned rows', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    const midtermRow = getRow('Midterm Bank')
    await openRowMenu(user, midtermRow)
    expect(screen.getByRole('menuitem', { name: 'Switch Offering' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Assign to Offering' })).not.toBeInTheDocument()

    const finalRow = getRow('Final Bank')
    await openRowMenu(user, finalRow)
    expect(screen.getByRole('menuitem', { name: 'Assign to Offering' })).toBeInTheDocument()
  })

  it('offers "Unassign from Offering" only on assigned rows', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    const midtermRow = getRow('Midterm Bank')
    await openRowMenu(user, midtermRow)
    expect(screen.getByRole('menuitem', { name: 'Unassign from Offering' })).toBeInTheDocument()

    const finalRow = getRow('Final Bank')
    await openRowMenu(user, finalRow)
    expect(screen.queryByRole('menuitem', { name: 'Unassign from Offering' })).not.toBeInTheDocument()
  })

  it('unassigns a bank from its offering and the row updates to Unassigned', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    const row = getRow('Midterm Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Unassign from Offering' }))

    await waitFor(() => {
      expect(removeBankFromOffering).toHaveBeenCalledWith(100, 10)
    })
    expect(await within(row).findByText('Unassigned')).toBeInTheDocument()
  })

  it('shows a backend error banner when unassigning fails', async () => {
    const user = userEvent.setup()
    removeBankFromOffering.mockRejectedValue({
      response: { data: { detail: 'Cannot unassign a bank used by a finalized exam.' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    const row = getRow('Midterm Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Unassign from Offering' }))

    expect(
      await screen.findByText('Cannot unassign a bank used by a finalized exam.')
    ).toBeInTheDocument()
  })

  it('assigns an unassigned bank to an offering via the picker modal', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Final Bank')

    const row = getRow('Final Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Assign to Offering' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fall 2026 · Section A' }))

    await waitFor(() => {
      expect(assignBankToOffering).toHaveBeenCalledWith(100, 11)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('switches an assigned bank to a different offering, offering only other offerings as targets', async () => {
    const user = userEvent.setup()
    const OFFERING_WINTER = { offering_id: 200, term: 'Winter', year: 2027, section: 'B', status: 'active' }
    fetchCourseOfferings.mockImplementation((courseId) =>
      Promise.resolve({ data: Number(courseId) === 1 ? [OFFERING_FALL, OFFERING_WINTER] : [] })
    )
    renderPage()
    await screen.findByText('Midterm Bank')

    const row = getRow('Midterm Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Switch Offering' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fall 2026 · Section A' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Winter 2027 · Section B' }))

    await waitFor(() => {
      expect(removeBankFromOffering).toHaveBeenCalledWith(100, 10)
      expect(assignBankToOffering).toHaveBeenCalledWith(200, 10)
    })
  })

  it('shows a backend error inside the modal when assignment fails, without closing it', async () => {
    const user = userEvent.setup()
    assignBankToOffering.mockRejectedValue({
      response: { data: { detail: 'Question bank is already assigned to this offering' } },
    })
    renderPage()
    await screen.findByText('Final Bank')

    const row = getRow('Final Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Assign to Offering' }))
    await user.click(await screen.findByRole('button', { name: 'Fall 2026 · Section A' }))

    expect(
      await screen.findByText('Question bank is already assigned to this offering')
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows an inline error under the row (no modal) when a course has no offerings to assign to', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Quiz Bank') // course 2 has zero offerings mocked

    const row = getRow('Quiz Bank')
    await openRowMenu(user, row)
    await user.click(screen.getByRole('menuitem', { name: 'Assign to Offering' }))

    expect(
      await within(row).findByText('No active offerings for this course yet.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('the course index lists every bank for a course once expanded, regardless of offering assignment', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Midterm Bank')

    await expandIndexCourse(user, 'Capstone Project')
    const index = getIndex()
    expect(within(index).getByRole('button', { name: 'Midterm Bank' })).toBeInTheDocument()
    expect(within(index).getByRole('button', { name: 'Final Bank' })).toBeInTheDocument()
  })
})

describe('QuestionBanksOverview manual bank creation', () => {
  it('toggles the create form and creates a bank for the chosen course', async () => {
    const user = userEvent.setup()
    createQuestionBank.mockResolvedValue({
      data: { bank_id: 99, bank_name: 'New Bank', course_id: 1, status: 'active' },
    })
    renderPage()
    await screen.findAllByText('Midterm Bank')

    expect(screen.queryByPlaceholderText('Bank Name')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '+ New Question Bank' }))

    await user.selectOptions(screen.getByLabelText('New bank course'), '1')
    await user.type(screen.getByPlaceholderText('Bank Name'), 'New Bank')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      expect(createQuestionBank).toHaveBeenCalledWith({
        course_id: 1,
        bank_name: 'New Bank',
        description: '',
      })
    })

    // Form closes and the whole list reloads after a successful create.
    await waitFor(() => expect(screen.queryByPlaceholderText('Bank Name')).not.toBeInTheDocument())
    expect(fetchQuestionBanks.mock.calls.length).toBeGreaterThan(2)
  })

  it('includes the offering_id when a course offering is selected for the new bank', async () => {
    const user = userEvent.setup()
    const OFFERING_FALL = { offering_id: 100, term: 'Fall', year: 2026, section: 'A', status: 'active' }
    fetchCourseOfferings.mockImplementation((courseId) =>
      Promise.resolve({ data: Number(courseId) === 1 ? [OFFERING_FALL] : [] })
    )
    createQuestionBank.mockResolvedValue({
      data: { bank_id: 99, bank_name: 'New Bank', course_id: 1, status: 'active' },
    })
    renderPage()
    await screen.findAllByText('Midterm Bank')

    await user.click(screen.getByRole('button', { name: '+ New Question Bank' }))
    await user.selectOptions(screen.getByLabelText('New bank course'), '1')
    await user.selectOptions(
      await screen.findByLabelText('New bank course offering (optional)'),
      '100'
    )
    await user.type(screen.getByPlaceholderText('Bank Name'), 'New Bank')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      expect(createQuestionBank).toHaveBeenCalledWith({
        course_id: 1,
        bank_name: 'New Bank',
        description: '',
        offering_id: 100,
      })
    })
  })
})

describe('QuestionBanksOverview import flow (global course/offering selectors)', () => {
  const OFFERING_FALL = { offering_id: 100, term: 'Fall', year: 2026, section: 'A', status: 'active' }
  const AIKEN_CONTENT = 'What is 2+2?\nA. 3\nB. 4\nANSWER: B'

  function makeAikenFile (content, name) {
    return new File([content], name, { type: 'text/plain' })
  }

  // The course/offering selectors only appear once a file has been chosen and
  // parsed (they live inside the preview section), so every scenario below
  // picks a file first.
  async function expandImportPanelAndSelectFile (user) {
    await user.click(screen.getByRole('button', { name: /Create Question Bank/ }))
    const input = screen.getByLabelText('Question bank import file')
    fireEvent.change(input, { target: { files: [makeAikenFile(AIKEN_CONTENT, 'algebra.txt')] } })
    await screen.findByText('1 question detected · 0 invalid')
  }

  it('loads offerings into the import selectors and imports with the chosen course/offering', async () => {
    const user = userEvent.setup()
    fetchCourseOfferings.mockImplementation((courseId) =>
      Promise.resolve({ data: Number(courseId) === 1 ? [OFFERING_FALL] : [] })
    )
    renderPage()
    await screen.findAllByText('Midterm Bank')

    await expandImportPanelAndSelectFile(user)
    await user.selectOptions(screen.getByLabelText('Course'), '1')
    await user.selectOptions(await screen.findByLabelText('Course offering (optional)'), '100')

    await user.click(screen.getByRole('button', { name: 'Import 1 Question' }))

    await waitFor(() => {
      expect(importQuestionBank).toHaveBeenCalledWith(
        expect.any(File),
        { courseId: 1, bankName: 'algebra', difficulties: { 1: 'medium' }, offeringId: 100 }
      )
    })
  })

  it('refreshes the bank list after a successful import', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')
    const initialFetchCount = fetchQuestionBanks.mock.calls.length

    await expandImportPanelAndSelectFile(user)
    await user.selectOptions(screen.getByLabelText('Course'), '1')

    // The next load picks up the newly imported bank.
    fetchQuestionBanks.mockImplementation((courseId) =>
      Promise.resolve({
        data: Number(courseId) === 1 ? [...BANKS_1, { bank_id: 99, bank_name: 'Imported Bank', question_count: 1, status: 'active' }] : BANKS_2,
      })
    )

    await user.click(screen.getByRole('button', { name: 'Import 1 Question' }))

    await waitFor(() => expect(fetchQuestionBanks.mock.calls.length).toBeGreaterThan(initialFetchCount))
    expect(await screen.findAllByText('Imported Bank')).not.toHaveLength(0)
  })

  it('ignores a stale course-offerings response when the import course selection changes quickly', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank') // let the initial page load settle first

    await expandImportPanelAndSelectFile(user)

    const resolvers = {}
    fetchCourseOfferings.mockImplementation((courseId) => new Promise((resolve) => {
      resolvers[courseId] = () => resolve({
        data: Number(courseId) === 1 ? [OFFERING_FALL] : [{ offering_id: 200, term: 'Winter', year: 2027, section: 'B', status: 'active' }],
      })
    }))

    const courseSelect = screen.getByLabelText('Course')
    await user.selectOptions(courseSelect, '1') // course 1 selected first...
    await user.selectOptions(courseSelect, '2') // ...then quickly replaced by course 2

    // Course 2's response arrives first; course 1's stale response arrives after.
    resolvers[2]()
    await screen.findByRole('option', { name: 'Winter 2027 · Section B' })
    resolvers[1]()

    // Give the stale (course-1) response's state update a chance to land
    // before asserting it didn't — otherwise this would pass trivially by
    // checking the DOM before that update ever applies.
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Winter 2027 · Section B' })).toBeInTheDocument()
    })

    // The stale course-1 offering must never appear once course 2 is selected.
    expect(screen.queryByRole('option', { name: 'Fall 2026 · Section A' })).not.toBeInTheDocument()
  })
})

describe('QuestionBanksOverview export', () => {
  it('exports a single bank via its card export icon', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    await user.click(screen.getByRole('button', { name: '⊞ Cards' }))

    const midtermCard = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(midtermCard).getByRole('button', { name: 'Export Question Bank' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await screen.findByText(/will be exported/)
    await user.click(screen.getByRole('button', { name: 'Confirm & Export' }))

    await waitFor(() => {
      expect(downloadQuestionBankExport).toHaveBeenCalledWith(
        10,
        { format: 'aiken', status: 'active', extension: 'txt' }
      )
    })
  })

  it('exports all banks across all courses by default from the header button', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    await user.click(screen.getByRole('button', { name: 'Export All Banks' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Course')).toHaveValue('all')
    await screen.findByText(/will be exported/)
    await user.click(screen.getByRole('button', { name: 'Confirm & Export' }))

    await waitFor(() => {
      expect(downloadQuestionBankExportBulk).toHaveBeenCalledWith(
        undefined,
        [10, 11, 20],
        { format: 'aiken', status: 'active', extension: 'txt' }
      )
    })
  })

  it('scopes the export to one course when selected from the picker', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    await user.click(screen.getByRole('button', { name: 'Export All Banks' }))
    await user.selectOptions(await screen.findByLabelText('Course'), '1')
    await screen.findByText(/will be exported/)
    await user.click(screen.getByRole('button', { name: 'Confirm & Export' }))

    await waitFor(() => {
      expect(downloadQuestionBankExportBulk).toHaveBeenCalledWith(
        1,
        [10, 11],
        { format: 'aiken', status: 'active', extension: 'txt' }
      )
    })
  })
})
