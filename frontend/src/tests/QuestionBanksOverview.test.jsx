import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import QuestionBanksOverview from '../pages/QuestionBanksOverview'
import { fetchCourses } from '../api/courses'
import { fetchQuestionBanks, fetchSharedBanks, updateBankStatus } from '../api/question_bank'

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
  fetchSharedBanks: vi.fn(),
  updateBankStatus: vi.fn(),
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
  fetchSharedBanks.mockResolvedValue({ data: [] })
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

  it('disables drag-to-reorder while a filter is active', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('Midterm Bank')

    expect(screen.getAllByLabelText('Drag to reorder').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Active' }))

    expect(screen.queryAllByLabelText('Drag to reorder')).toHaveLength(0)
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

  it('renders a Shared Banks section populated from fetchSharedBanks, including archived banks with a status badge, without owner info', async () => {
    fetchSharedBanks.mockResolvedValue({
      data: [
        {
          bank_id: 30,
          bank_name: 'Other Instructor Bank',
          status: 'archived',
          course_name: 'Data Structures',
          question_count: 4,
        },
      ],
    })

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Shared Banks' })).toBeInTheDocument()
    const card = screen.getByText('Other Instructor Bank').closest('div').parentElement
    expect(within(card).getByText('Archived')).toBeInTheDocument()
    expect(screen.getByText('Course: Data Structures')).toBeInTheDocument()
    expect(screen.getByText('4 questions')).toBeInTheDocument()
    expect(screen.queryByText(/Owner:/)).not.toBeInTheDocument()
  })

  it('navigating from a shared bank card goes to the bank detail page', async () => {
    const user = userEvent.setup()
    fetchSharedBanks.mockResolvedValue({
      data: [{
        bank_id: 30,
        bank_name: 'Other Instructor Bank',
        course_name: 'Data Structures',
        question_count: 4,
      }],
    })

    renderPage()
    await screen.findByText('Other Instructor Bank')

    await user.click(screen.getByText('Other Instructor Bank'))

    expect(await screen.findByRole('heading', { name: 'Bank Detail' })).toBeInTheDocument()
  })
})
