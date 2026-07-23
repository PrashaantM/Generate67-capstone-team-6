import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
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
} from '../api/question_bank'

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
}))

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
