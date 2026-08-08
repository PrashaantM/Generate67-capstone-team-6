import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import CourseQuestionBanksPanel from '../components/dashboard/CourseQuestionBanksPanel'
import { fetchQuestionBanks } from '../api/question_bank'

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
}))

function renderPanel(courseId) {
  return render(
    <MemoryRouter>
      <CourseQuestionBanksPanel courseId={courseId} />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

it('renders question banks for the given course', async () => {
  fetchQuestionBanks.mockResolvedValue({
    data: [{ bank_id: 1, bank_name: 'Bank A', question_count: 5, status: 'active' }],
  })
  renderPanel('1')

  expect(await screen.findByText('Bank A')).toBeInTheDocument()
})

it('opens a question bank via keyboard by activating the bank name link', async () => {
  fetchQuestionBanks.mockResolvedValue({
    data: [{ bank_id: 7, bank_name: 'Bank A', question_count: 5, status: 'active' }],
  })
  const user = userEvent.setup()
  renderPanel('1')

  const link = await screen.findByRole('link', { name: 'Bank A' })
  // Two ways to reach the same bank via keyboard: the whole row (a second
  // findByRole('link') match, since it also carries role="link") is the
  // first tab stop for a larger hit area, then the bank-name link itself.
  await user.tab()
  await user.tab()
  expect(link).toHaveFocus()
  expect(link).toHaveAttribute('href', '/banks/7')
})

it('opens a question bank via keyboard by activating the row itself', async () => {
  fetchQuestionBanks.mockResolvedValue({
    data: [{ bank_id: 7, bank_name: 'Bank A', question_count: 5, status: 'active' }],
  })
  const user = userEvent.setup()
  renderPanel('1')

  await screen.findByText('Bank A')
  const row = screen.getByRole('link', { name: 'Open question bank Bank A' })
  await user.tab()
  expect(row).toHaveFocus()
})

it('ignores a slower, older request when the course changes before it resolves', async () => {
  let resolveCourseA
  const courseAPromise = new Promise((resolve) => {
    resolveCourseA = resolve
  })
  fetchQuestionBanks.mockImplementation((courseId) => {
    if (String(courseId) === '1') return courseAPromise
    return Promise.resolve({
      data: [{ bank_id: 2, bank_name: 'Course B Bank', question_count: 3, status: 'active' }],
    })
  })

  const { rerender } = render(
    <MemoryRouter>
      <CourseQuestionBanksPanel courseId="1" />
    </MemoryRouter>
  )

  rerender(
    <MemoryRouter>
      <CourseQuestionBanksPanel courseId="2" />
    </MemoryRouter>
  )

  expect(await screen.findByText('Course B Bank')).toBeInTheDocument()

  // Course A's slow request finally resolves after course B's banks are
  // already showing -- it must not overwrite them.
  resolveCourseA({
    data: [{ bank_id: 1, bank_name: 'Course A Bank', question_count: 1, status: 'active' }],
  })

  await waitFor(() => expect(fetchQuestionBanks).toHaveBeenCalledTimes(2))
  expect(screen.getByText('Course B Bank')).toBeInTheDocument()
  expect(screen.queryByText('Course A Bank')).not.toBeInTheDocument()
})
