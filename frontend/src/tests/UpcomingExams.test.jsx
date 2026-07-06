import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, describe, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import UpcomingExams from '../components/dashboard/UpcomingExams'
import { fetchUpcomingExams } from '../api/client'

const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('../api/client', () => ({
  default: { get: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
  fetchUpcomingExams: vi.fn(),
}))

const UPCOMING_RESPONSE = {
  exams: [
    {
      exam_id: 1,
      exam_title: 'Midterm Exam',
      exam_date: '2026-07-10',
      db_status: 'finalized',
      display_status: 'scheduled',
      offering_id: 10,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      exam_id: 2,
      exam_title: 'Final Exam',
      exam_date: '2026-07-06',
      db_status: 'finalized',
      display_status: 'in-progress',
      offering_id: 10,
      created_at: '2026-01-02T00:00:00Z',
    },
  ],
  timestamp: '2026-07-06T12:00:00Z',
}

function renderComponent() {
  render(
    <MemoryRouter>
      <UpcomingExams />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockNavigate.mockReset()
  fetchUpcomingExams.mockResolvedValue({ data: UPCOMING_RESPONSE })
})


// loading state

describe('loading state', () => {
  it('shows loading skeleton while fetch is pending', () => {
    fetchUpcomingExams.mockReturnValue(new Promise(() => {}))
    renderComponent()
    expect(screen.getByLabelText('Loading upcoming exams')).toBeInTheDocument()
  })

  it('hides skeleton after successful load', async () => {
    renderComponent()
    await screen.findByText('Midterm Exam')
    expect(screen.queryByLabelText('Loading upcoming exams')).not.toBeInTheDocument()
  })
})


// populated state

describe('populated state', () => {
  it('renders the section heading', async () => {
    renderComponent()
    expect(await screen.findByRole('heading', { name: /upcoming exams/i })).toBeInTheDocument()
  })

  it('renders all exam titles', async () => {
    renderComponent()
    expect(await screen.findByText('Midterm Exam')).toBeInTheDocument()
    expect(screen.getByText('Final Exam')).toBeInTheDocument()
  })

  it('renders formatted exam dates', async () => {
    renderComponent()
    await screen.findByText('Midterm Exam')
    expect(screen.getByText(/Jul 10, 2026/i)).toBeInTheDocument()
    expect(screen.getByText(/Jul 6, 2026/i)).toBeInTheDocument()
  })

  it('renders Scheduled badge for scheduled exams', async () => {
    renderComponent()
    await screen.findByText('Midterm Exam')
    expect(screen.getByText('Scheduled')).toBeInTheDocument()
  })

  it('renders In Progress badge for in-progress exams', async () => {
    renderComponent()
    await screen.findByText('Final Exam')
    expect(screen.getByText('In Progress')).toBeInTheDocument()
  })

  it('navigates to exam detail on row click', async () => {
    renderComponent()
    const row = await screen.findByRole('button', { name: /view exam: midterm exam/i })
    fireEvent.click(row)
    expect(mockNavigate).toHaveBeenCalledWith('/exams/1')
  })

  it('navigates to exam detail on Enter key', async () => {
    renderComponent()
    const row = await screen.findByRole('button', { name: /view exam: final exam/i })
    fireEvent.keyDown(row, { key: 'Enter' })
    expect(mockNavigate).toHaveBeenCalledWith('/exams/2')
  })
})


// empty state

describe('empty state', () => {
  beforeEach(() => {
    fetchUpcomingExams.mockResolvedValue({ data: { exams: [], timestamp: '2026-07-06T12:00:00Z' } })
  })

  it('shows empty message when there are no upcoming exams', async () => {
    renderComponent()
    expect(await screen.findByText('No upcoming exams scheduled.')).toBeInTheDocument()
  })

  it('does not render a table when there are no exams', async () => {
    renderComponent()
    await screen.findByText('No upcoming exams scheduled.')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})


// error state

describe('error state', () => {
  beforeEach(() => {
    fetchUpcomingExams.mockRejectedValue(new Error('Network error'))
  })

  it('shows error message on fetch failure', async () => {
    renderComponent()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(/failed to load upcoming exams/i)).toBeInTheDocument()
  })

  it('shows a Retry button on error', async () => {
    renderComponent()
    expect(await screen.findByRole('button', { name: /retry/i })).toBeInTheDocument()
  })

  it('clicking Retry re-fetches exams', async () => {
    fetchUpcomingExams
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce({ data: UPCOMING_RESPONSE })

    renderComponent()
    const retryBtn = await screen.findByRole('button', { name: /retry/i })
    fireEvent.click(retryBtn)
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByText('Midterm Exam')).toBeInTheDocument()
  })
})


// 401 authorization error

describe('authorization', () => {
  it('shows session-expired message on 401 response', async () => {
    const authError = Object.assign(new Error('Unauthorized'), {
      response: { status: 401 },
    })
    fetchUpcomingExams.mockRejectedValue(authError)
    renderComponent()
    expect(await screen.findByText(/session expired/i)).toBeInTheDocument()
  })
})
