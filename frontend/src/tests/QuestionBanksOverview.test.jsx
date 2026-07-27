import React from 'react'
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import QuestionBanksOverview from '../pages/QuestionBanksOverview'
import { fetchCourses, fetchCourseOfferings } from '../api/courses'
import {
  fetchQuestionBanks,
  updateQuestionBank,
  updateBankStatus,
  fetchOfferingBanks,
  assignBankToOffering,
  removeBankFromOffering,
  createQuestionBank,
  importQuestionBank,
  fetchSharedWithMe,
  duplicateQuestionBank,
  fetchBankShares,
  removeBankShare,
} from '../api/question_bank'
import {
  fetchQuestions,
  downloadQuestionBankExport,
  downloadQuestionBankExportBulk,
} from '../api/client'
import { useAuth } from '../context/AuthContext'

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
  updateQuestionBank: vi.fn(),
  updateBankStatus: vi.fn(),
  fetchOfferingBanks: vi.fn(),
  assignBankToOffering: vi.fn(),
  removeBankFromOffering: vi.fn(),
  createQuestionBank: vi.fn(),
  importQuestionBank: vi.fn(),
  fetchSharedWithMe: vi.fn(),
  duplicateQuestionBank: vi.fn(),
  fetchBankShares: vi.fn(),
  addBankShare: vi.fn(),
  updateBankShare: vi.fn(),
  removeBankShare: vi.fn(),}))

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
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

const BANK_ACCESS = { can_edit: true, can_copy: true, can_manage_shares: true }

const BANKS_1 = [
  { bank_id: 10, bank_name: 'Midterm Bank', course_id: 1, question_count: 5, status: 'active', ...BANK_ACCESS },
  { bank_id: 11, bank_name: 'Final Bank', course_id: 1, question_count: 8, status: 'active', ...BANK_ACCESS },
]

const BANKS_2 = [
  { bank_id: 20, bank_name: 'Quiz Bank', course_id: 2, question_count: 3, status: 'active', ...BANK_ACCESS },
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

function CoursesStub() {
  const location = useLocation()
  return <h1>Courses{location.state?.openCreate ? ' (create open)' : ''}</h1>
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/question-banks']}>
      <Routes>
        <Route path="/question-banks" element={<QuestionBanksOverview />} />
        <Route path="/banks/:bankId" element={<BankDetailStub />} />
        <Route path="/courses" element={<CoursesStub />} />
      </Routes>
    </MemoryRouter>
  )
}

function getIndex() {
  return screen.getByRole('navigation', { name: /courses and question banks index/i })
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchCourses.mockResolvedValue({ data: COURSES })
  fetchQuestionBanks.mockImplementation((courseId) =>
    Promise.resolve({ data: courseId === 1 ? BANKS_1 : BANKS_2 })
  )
  updateQuestionBank.mockResolvedValue({ data: {} })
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
  fetchSharedWithMe.mockResolvedValue({ data: [] })
  duplicateQuestionBank.mockResolvedValue({ data: { bank_id: 999 } })
  fetchBankShares.mockResolvedValue({ data: [] })
  useAuth.mockReturnValue({ user: { user_id: 1 } })
})

describe('QuestionBanksOverview', () => {
  it('groups banks by course', async () => {
    renderPage()

    expect(await screen.findAllByText('Midterm Bank')).toHaveLength(2)
    expect(screen.getAllByText('Final Bank')).toHaveLength(2)
    expect(screen.getAllByText('Quiz Bank')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: /Capstone Project/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Data Structures/ })).toBeInTheDocument()
  })

  it('shows a collapsible index of courses and banks, open by default', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    expect(within(getIndex()).getByRole('button', { name: 'Midterm Bank' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /hide index/i }))
    expect(screen.queryByRole('navigation', { name: /courses and question banks index/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /courses/i }))
    expect(await screen.findByRole('navigation', { name: /courses and question banks index/i })).toBeInTheDocument()
  })

  it('clicking a bank in the index scrolls its card into view', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    await user.click(within(getIndex()).getByRole('button', { name: 'Quiz Bank' }))

    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled())
    expect(scrollIntoView.mock.instances[0].id).toBe('bank-card-20')
  })

  it('navigating from a bank card goes to the bank detail page, passing the course id', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    await user.click(screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]'))

    expect(await screen.findByRole('heading', { name: 'Bank Detail' })).toBeInTheDocument()
    expect(screen.getByText('Course 1')).toBeInTheDocument()
  })

  it('archives an active bank from its card without navigating to it', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const card = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(card).getByRole('button', { name: 'Archive' }))

    await waitFor(() => {
      expect(updateBankStatus).toHaveBeenCalledWith(10, 1, 'archived')
    })

    expect(await within(card).findByRole('button', { name: 'Activate' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Bank Detail' })).not.toBeInTheDocument()
  })

  it('edits a question bank from its card without navigating to it', async () => {
    const user = userEvent.setup()
    const updated = { bank_id: 10, bank_name: 'Renamed Bank', course_id: 1, question_count: 5, status: 'active' }
    updateQuestionBank.mockResolvedValue({ data: updated })
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const card = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(card).getByRole('button', { name: 'Edit this question bank' }))

    const nameInput = within(card).getByDisplayValue('Midterm Bank')
    fireEvent.change(nameInput, { target: { value: 'Renamed Bank' } })
    await user.click(within(card).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(updateQuestionBank).toHaveBeenCalledWith(10, 1, {
        bank_name: 'Renamed Bank',
        description: '',
      })
    })

    expect(await screen.findAllByText('Renamed Bank')).not.toHaveLength(0)
    expect(screen.queryByRole('heading', { name: 'Bank Detail' })).not.toBeInTheDocument()
  })

  it('opens the share modal from a bank card without navigating to it', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const card = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(card).getByRole('button', { name: 'Manage sharing for this question bank' }))

    expect(await screen.findByText('Manage sharing — "Midterm Bank"')).toBeInTheDocument()
    expect(fetchBankShares).toHaveBeenCalledWith(10)
    expect(screen.queryByRole('heading', { name: 'Bank Detail' })).not.toBeInTheDocument()
  })

  it('hides the share icon when the list response says the user cannot manage shares', async () => {
    fetchQuestionBanks.mockImplementation((courseId) =>
      Promise.resolve({
        data: courseId === 1
          ? [{ ...BANKS_1[0], can_manage_shares: false }, BANKS_1[1]]
          : BANKS_2,
      })
    )
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const midtermCard = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    expect(within(midtermCard).queryByRole('button', { name: 'Manage sharing for this question bank' })).not.toBeInTheDocument()
    const finalCard = screen.getAllByText('Final Bank')[0].closest('div[id^="bank-card-"]')
    expect(within(finalCard).getByRole('button', { name: 'Manage sharing for this question bank' })).toBeInTheDocument()
  })

  it('shows a share-count badge only when a bank has been shared', async () => {
    fetchQuestionBanks.mockImplementation((courseId) =>
      Promise.resolve({
        data: courseId === 1
          ? [{ ...BANKS_1[0], share_count: 3 }, BANKS_1[1]]
          : BANKS_2,
      })
    )
    renderPage()
    await screen.findAllByText('Midterm Bank')

    expect(await screen.findByTitle(/Shared with 3 instructors/)).toHaveTextContent('3')
    expect(screen.getAllByTitle(/Shared with/)).toHaveLength(1)
  })

  it('shows an archived bank under its course when the Archived filter is applied, and it can be unarchived', async () => {
    const user = userEvent.setup()
    fetchQuestionBanks.mockImplementation((courseId) =>
      Promise.resolve({
        data: courseId === 1 ? [{ ...BANKS_1[0], status: 'archived' }] : BANKS_2,
      })
    )
    renderPage()
    await screen.findAllByText('Quiz Bank')

    await user.click(screen.getByRole('button', { name: 'Archived' }))

    expect(screen.getByRole('heading', { name: /Capstone Project/ })).toBeInTheDocument()
    expect(screen.getAllByText('Midterm Bank').length).toBeGreaterThan(0)
    expect(screen.queryByText('Quiz Bank')).not.toBeInTheDocument()

    const card = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(card).getByRole('button', { name: 'Activate' }))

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
    await screen.findAllByText('Midterm Bank')

    const card = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(card).getByRole('button', { name: 'Archive' }))

    expect(
      await screen.findByText('Cannot archive a bank used by a finalized exam.')
    ).toBeInTheDocument()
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

  it('groups banks into Unassigned and per-offering sub-sections with headings', async () => {
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const course1Section = screen.getByRole('heading', { name: /Capstone Project/ }).closest('div')
    const assignedHeading = within(course1Section).getByRole(
      'heading', { name: 'Assigned: Fall 2026 · Section A' }
    )
    expect(assignedHeading).toBeInTheDocument()
    expect(within(course1Section).getByRole('heading', { name: 'Unassigned' })).toBeInTheDocument()

    // Midterm Bank (assigned) is under the offering heading, not Unassigned.
    expect(within(assignedHeading.closest('div')).getByText('Midterm Bank')).toBeInTheDocument()
  })

  it('shows "Assign" on unassigned cards and "Switch" on assigned cards', async () => {
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const midtermCard = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    expect(within(midtermCard).getByRole('button', { name: 'Switch' })).toBeInTheDocument()

    const finalCard = screen.getAllByText('Final Bank')[0].closest('div[id^="bank-card-"]')
    expect(within(finalCard).getByRole('button', { name: 'Assign' })).toBeInTheDocument()
  })

  it('shows an Unassign button only on assigned cards, not on unassigned ones', async () => {
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const midtermCard = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    expect(within(midtermCard).getByRole('button', { name: 'Unassign' })).toBeInTheDocument()

    const finalCard = screen.getAllByText('Final Bank')[0].closest('div[id^="bank-card-"]')
    expect(within(finalCard).queryByRole('button', { name: 'Unassign' })).not.toBeInTheDocument()
  })

  it('unassigns a bank from its offering and moves it into the Unassigned section', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const midtermCard = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(midtermCard).getByRole('button', { name: 'Unassign' }))

    await waitFor(() => {
      expect(removeBankFromOffering).toHaveBeenCalledWith(100, 10)
    })

    const course1Section = screen.getByRole('heading', { name: /Capstone Project/ }).closest('div')
    const unassignedHeading = await within(course1Section).findByRole('heading', { name: 'Unassigned' })
    expect(within(unassignedHeading.closest('div')).getByText('Midterm Bank')).toBeInTheDocument()
  })

  it('shows a backend error banner when unassigning fails', async () => {
    const user = userEvent.setup()
    removeBankFromOffering.mockRejectedValue({
      response: { data: { detail: 'Cannot unassign a bank used by a finalized exam.' } },
    })
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const midtermCard = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(midtermCard).getByRole('button', { name: 'Unassign' }))

    expect(
      await screen.findByText('Cannot unassign a bank used by a finalized exam.')
    ).toBeInTheDocument()
  })

  it('assigns an unassigned bank to an offering via the picker modal', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Final Bank')

    const finalCard = screen.getAllByText('Final Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(finalCard).getByRole('button', { name: 'Assign' }))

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
    await screen.findAllByText('Midterm Bank')

    const midtermCard = screen.getAllByText('Midterm Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(midtermCard).getByRole('button', { name: 'Switch' }))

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
    await screen.findAllByText('Final Bank')

    const finalCard = screen.getAllByText('Final Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(finalCard).getByRole('button', { name: 'Assign' }))
    await user.click(await screen.findByRole('button', { name: 'Fall 2026 · Section A' }))

    expect(
      await screen.findByText('Question bank is already assigned to this offering')
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows an inline error under the button (no modal) when a course has no offerings to assign to', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Quiz Bank') // course 2 has zero offerings mocked

    const quizCard = screen.getAllByText('Quiz Bank')[0].closest('div[id^="bank-card-"]')
    await user.click(within(quizCard).getByRole('button', { name: 'Assign' }))

    expect(
      await within(quizCard).findByText('No active offerings for this course yet.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('updates the Course > Offering > Bank index tree to match the grouping', async () => {
    renderPage()
    await screen.findAllByText('Midterm Bank')

    const index = getIndex()
    expect(within(index).getAllByText('Unassigned').length).toBe(2) // one per course
    expect(within(index).getByText('Fall 2026 · Section A')).toBeInTheDocument()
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

describe('QuestionBanksOverview "Shared With Me" tab (UR2.27)', () => {
  const VIEW_BANK = {
    bank_id: 501,
    bank_name: 'View Only Bank',
    description: 'A shared bank',
    difficulty: 'easy',
    status: 'active',
    question_count: 3,
    permission: 'view',
  }

  const EDIT_BANK = {
    bank_id: 502,
    bank_name: 'Editable Bank',
    difficulty: 'hard',
    status: 'archived',
    question_count: 5,
    permission: 'edit',
  }

  it('defaults to the "My Question Banks" tab', async () => {
    renderPage()
    await screen.findAllByText('Midterm Bank')

    expect(screen.getByRole('tab', { name: 'My Question Banks' })).toHaveAttribute('aria-selected', 'true')
    expect(fetchSharedWithMe).not.toHaveBeenCalled()
  })

  it('lazily loads and lists shared banks with their permission badge when switching tabs', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [VIEW_BANK, EDIT_BANK] })

    renderPage()
    await screen.findAllByText('Midterm Bank')

    fireEvent.click(screen.getByRole('tab', { name: 'Shared With Me' }))

    expect(await screen.findByText('View Only Bank')).toBeInTheDocument()
    expect(screen.getByText('Editable Bank')).toBeInTheDocument()
    expect(screen.getByText('View')).toBeInTheDocument()
    expect(fetchSharedWithMe).toHaveBeenCalledTimes(1)
  })

  it('shows an empty state when nothing has been shared', async () => {
    renderPage()
    await screen.findAllByText('Midterm Bank')

    fireEvent.click(screen.getByRole('tab', { name: 'Shared With Me' }))

    expect(await screen.findByText('Nothing shared with you yet')).toBeInTheDocument()
  })

  it('filters shared banks by status and difficulty', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [VIEW_BANK, EDIT_BANK] })

    renderPage()
    await screen.findAllByText('Midterm Bank')
    fireEvent.click(screen.getByRole('tab', { name: 'Shared With Me' }))
    await screen.findByText('View Only Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Archived' }))
    expect(screen.queryByText('View Only Bank')).not.toBeInTheDocument()
    expect(screen.getByText('Editable Bank')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'easy' } })
    expect(screen.getByText('View Only Bank')).toBeInTheDocument()
    expect(screen.queryByText('Editable Bank')).not.toBeInTheDocument()
  })

  it('only shows "Copy to My Course" for edit permission, not view', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [VIEW_BANK, EDIT_BANK] })

    renderPage()
    await screen.findAllByText('Midterm Bank')
    fireEvent.click(screen.getByRole('tab', { name: 'Shared With Me' }))
    await screen.findByText('View Only Bank')

    expect(screen.getAllByRole('button', { name: 'Copy to My Course' })).toHaveLength(1)
  })

  it('copies a shared bank into a course the user owns', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [EDIT_BANK] })
    fetchCourses.mockResolvedValue({ data: COURSES.map((c) => ({ ...c, created_by_user_id: 1 })) })

    renderPage()
    await screen.findAllByText('Midterm Bank')
    fireEvent.click(screen.getByRole('tab', { name: 'Shared With Me' }))
    await screen.findByText('Editable Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Copy to My Course' }))

    const courseSelect = await screen.findByLabelText('Target course')
    fireEvent.change(courseSelect, { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))

    await waitFor(() =>
      expect(duplicateQuestionBank).toHaveBeenCalledWith(502, {
        targetCourseId: 1,
        targetOfferingId: null,
        newName: '',
      })
    )
  })

  it('tells an instructor with no courses of their own to create one before copying', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [EDIT_BANK] })
    fetchCourses.mockResolvedValue({ data: COURSES.map((c) => ({ ...c, created_by_user_id: 2 })) })

    renderPage()
    await screen.findAllByText('Midterm Bank')
    fireEvent.click(screen.getByRole('tab', { name: 'Shared With Me' }))
    await screen.findByText('Editable Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Copy to My Course' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "You don't own any active courses yet. Please create a course first before copying this bank."
    )
    expect(screen.getByRole('button', { name: 'Copy' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'create a course' }))
    expect(await screen.findByRole('heading', { name: 'Courses (create open)' })).toBeInTheDocument()
  })
})

describe('QuestionBanksOverview "Manage Shares" tab (UR2.27)', () => {
  it('lists owned banks that have share recipients and opens manage access', async () => {
    fetchQuestionBanks.mockImplementation((courseId) => {
      if (Number(courseId) === 1) {
        return Promise.resolve({
          data: [
            { ...BANKS_1[0], share_count: 2 },
            { ...BANKS_1[1], share_count: 0 },
          ],
        })
      }
      return Promise.resolve({ data: BANKS_2 })
    })
    fetchBankShares.mockResolvedValue({
      data: [{
        user_id: 2,
        email: 'instructor2@example.com',
        first_name: 'Two',
        last_name: 'Instructor',
        permission: 'view',
      }],
    })

    renderPage()
    await screen.findAllByText('Midterm Bank')

    fireEvent.click(screen.getByRole('tab', { name: 'Manage Shares' }))

    expect(await screen.findByText(/2 with access/)).toBeInTheDocument()
    expect(screen.queryByText('Final Bank')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Manage access' }))
    expect(await screen.findByText('Manage sharing — "Midterm Bank"')).toBeInTheDocument()
    expect(await screen.findByText('People with access')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Remove access' })).toBeInTheDocument()
    expect(within(screen.getByLabelText('People with access')).getByText('instructor2@example.com')).toBeInTheDocument()
  })

  it('opens manage access from the card without navigating to questions', async () => {
    fetchQuestionBanks.mockImplementation((courseId) => {
      if (Number(courseId) === 1) {
        return Promise.resolve({
          data: [{ ...BANKS_1[0], share_count: 1 }],
        })
      }
      return Promise.resolve({ data: BANKS_2 })
    })
    fetchBankShares.mockResolvedValue({ data: [] })

    renderPage()
    await screen.findAllByText('Midterm Bank')

    fireEvent.click(screen.getByRole('tab', { name: 'Manage Shares' }))
    await screen.findByText(/1 with access/)

    fireEvent.click(screen.getByRole('button', { name: /Manage access for Midterm Bank/i }))

    expect(await screen.findByText('Manage sharing — "Midterm Bank"')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Bank Detail' })).not.toBeInTheDocument()
  })

  it('revokes access from Manage Shares and refreshes the share list', async () => {
    const shareRow = {
      user_id: 2,
      email: 'instructor2@example.com',
      first_name: 'Two',
      last_name: 'Instructor',
      permission: 'view',
    }
    fetchQuestionBanks.mockImplementation((courseId) => {
      if (Number(courseId) === 1) {
        return Promise.resolve({
          data: [{ ...BANKS_1[0], share_count: 1 }],
        })
      }
      return Promise.resolve({ data: BANKS_2 })
    })
    fetchBankShares
      .mockResolvedValueOnce({ data: [shareRow] })
      .mockResolvedValueOnce({ data: [] })
    removeBankShare.mockResolvedValue({})

    renderPage()
    await screen.findAllByText('Midterm Bank')

    fireEvent.click(screen.getByRole('tab', { name: 'Manage Shares' }))
    fireEvent.click(screen.getByRole('button', { name: 'Manage access' }))

    await screen.findByText('Manage sharing — "Midterm Bank"')
    fireEvent.click(screen.getByRole('button', { name: 'Remove access' }))

    await waitFor(() => {
      expect(removeBankShare).toHaveBeenCalledWith(10, 2)
    })
    expect(await screen.findByText('Not shared yet')).toBeInTheDocument()
    expect(fetchBankShares).toHaveBeenCalledTimes(2)
  })

  it('shows an empty state when nothing has been shared out yet', async () => {
    renderPage()
    await screen.findAllByText('Midterm Bank')

    fireEvent.click(screen.getByRole('tab', { name: 'Manage Shares' }))

    expect(await screen.findByText('No shared banks yet')).toBeInTheDocument()
  })
})
