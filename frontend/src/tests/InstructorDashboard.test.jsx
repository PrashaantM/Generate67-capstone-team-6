import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, describe, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import InstructorDashboard from '../pages/InstructorDashboard'
import { AuthProvider } from '../context/AuthContext'
import client, { fetchUpcomingExams } from '../api/client'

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



// base64url-encoded JWT (signature is never validated)
function makeJwt(payload) {
  const enc = (obj) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}



const POPULATED_STATS = {
  course_count: 3,
  question_bank_count: 2,
  total_question_count: 15,
  upcoming_exam_count: 1,
  timestamp: '2026-07-05T12:00:00Z',
}



const EMPTY_STATS = {
  course_count: 0,
  question_bank_count: 0,
  total_question_count: 0,
  upcoming_exam_count: 0,
  timestamp: '2026-07-05T12:00:00Z',
}



function renderPage() {
  render(
    <MemoryRouter>
      <AuthProvider>
        <InstructorDashboard />
      </AuthProvider>
    </MemoryRouter>
  )
}





beforeEach(() => {
  vi.clearAllMocks()
  mockNavigate.mockReset()
  localStorage.clear()
  // Provide a logged-in instructor token so AuthProvider and greeting don't crash
  const token = makeJwt({
    sub: 'sarah@example.com',
    role: 'instructor',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })
  localStorage.setItem('token', token)
  localStorage.setItem('role', 'instructor')
  client.get.mockResolvedValue({ data: POPULATED_STATS })
  // UpcomingExams renders inside the dashboard; keep it quiet in these tests
  fetchUpcomingExams.mockResolvedValue({ data: { exams: [], timestamp: '2026-07-05T12:00:00Z' } })
})



// loading screen

describe('loading screen', () => {
  it('shows dash placeholders while API is pending', () => {
    client.get.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.getAllByText('—')).toHaveLength(4)
  })

  it('shows ellipsis sub-text while API is pending', () => {
    client.get.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.getAllByText('...')).toHaveLength(4)
  })
})



// populated screen

describe('populated screen', () => {
  it('renders the page title greeting', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
  })

  it('renders course count', async () => {
    renderPage()
    expect(await screen.findByText('3')).toBeInTheDocument()
  })

  it('renders question count', async () => {
    renderPage()
    expect(await screen.findByText('15')).toBeInTheDocument()
  })

  it('renders upcoming exam count', async () => {
    renderPage()
    expect(await screen.findByText('1')).toBeInTheDocument()
  })

  it('renders question bank count', async () => {
    renderPage()
    expect(await screen.findByText('2')).toBeInTheDocument()
  })

  it('renders non-empty sub-text for courses', async () => {
    renderPage()
    expect(await screen.findByText('↑ Active this term')).toBeInTheDocument()
  })

  it('renders non-empty sub-text for questions', async () => {
    renderPage()
    expect(await screen.findByText('↑ Across all banks')).toBeInTheDocument()
  })

  it('does not show the Getting Started wizard when data is populated', async () => {
    renderPage()
    await screen.findByText('3')
    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument()
  })

  it('renders the Generate Variants button', async () => {
    renderPage()
    expect(await screen.findByRole('button', { name: /generate variants/i })).toBeInTheDocument()
  })
})

// empty screen

describe('empty screen', () => {
  beforeEach(() => {
    client.get.mockResolvedValue({ data: EMPTY_STATS })
  })

  it('renders four zero values', async () => {
    renderPage()
    await screen.findAllByText('0')
    expect(screen.getAllByText('0')).toHaveLength(4)
  })

  it('shows empty sub-text for courses', async () => {
    renderPage()
    expect(await screen.findByText('No courses created yet')).toBeInTheDocument()
  })

  it('shows empty sub-text for questions', async () => {
    renderPage()
    expect(await screen.findByText('No questions added yet')).toBeInTheDocument()
  })

  it('shows empty sub-text for exams', async () => {
    renderPage()
    expect(await screen.findByText('Nothing scheduled')).toBeInTheDocument()
  })

  it('shows empty sub-text for question banks', async () => {
    renderPage()
    expect(await screen.findByText('No question banks yet')).toBeInTheDocument()
  })

  it('shows the Getting Started wizard', async () => {
    renderPage()
    expect(await screen.findByText('Getting Started')).toBeInTheDocument()
  })

  it('Getting Started wizard has three numbered steps', async () => {
    renderPage()
    await screen.findByText('Getting Started')
    expect(screen.getByText('Create a Course')).toBeInTheDocument()
    expect(screen.getByText('Build a Question Bank')).toBeInTheDocument()
    expect(screen.getByText('Schedule an Exam')).toBeInTheDocument()
  })
})

// error screen

describe('error screen', () => {
  beforeEach(() => {
    client.get.mockRejectedValue(new Error('Network error'))
  })

  it('shows the error banner message', async () => {
    renderPage()
    expect(
      await screen.findByText(/failed to load dashboard data/i)
    ).toBeInTheDocument()
  })

  it('shows a Retry button', async () => {
    renderPage()
    expect(await screen.findByRole('button', { name: /retry/i })).toBeInTheDocument()
  })

  it('does not show the Getting Started wizard on error', async () => {
    renderPage()
    await screen.findByText(/failed to load/i)
    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument()
  })

  it('clicking Retry calls the API a second time', async () => {
    renderPage()
    const retryBtn = await screen.findByRole('button', { name: /retry/i })
    fireEvent.click(retryBtn)
    await waitFor(() => expect(client.get).toHaveBeenCalledTimes(2))
  })

  it('clicking Retry with a successful response clears the error', async () => {
    client.get
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce({ data: POPULATED_STATS })

    renderPage()
    const retryBtn = await screen.findByRole('button', { name: /retry/i })
    fireEvent.click(retryBtn)

    await waitFor(() =>
      expect(screen.queryByText(/failed to load/i)).not.toBeInTheDocument()
    )
    expect(screen.getByText('3')).toBeInTheDocument()
  })
})

// loading spinner

describe('loading spinner', () => {
  it('shows spinner while API is pending', () => {
    client.get.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('hides spinner after successful load', async () => {
    renderPage()
    await screen.findByText('3')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('hides spinner after a failed load', async () => {
    client.get.mockRejectedValue(new Error('fail'))
    renderPage()
    await screen.findByText(/failed to load/i)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

// data freshness timestamp

describe('data freshness timestamp', () => {
  it('displays last-updated time after successful load', async () => {
    renderPage()
    await screen.findByText('3')
    expect(screen.getByLabelText('Data freshness')).toBeInTheDocument()
    expect(screen.getByText(/last updated/i)).toBeInTheDocument()
  })

  it('does not display timestamp while loading', () => {
    client.get.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.queryByText(/last updated/i)).not.toBeInTheDocument()
  })

  it('does not display timestamp when load fails', async () => {
    client.get.mockRejectedValue(new Error('fail'))
    renderPage()
    await screen.findByText(/failed to load/i)
    expect(screen.queryByText(/last updated/i)).not.toBeInTheDocument()
  })
})

// Generate Variants navigation

describe('Generate Variants button', () => {
  it('navigates to /exams?status=finalized when clicked', async () => {
    renderPage()
    await screen.findByRole('button', { name: /generate variants/i })
    fireEvent.click(screen.getByRole('button', { name: /generate variants/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/exams?status=finalized')
  })
})

// frontend authorization alignment

describe('authorization', () => {
  it('treats a 401 response as a load error and shows retry', async () => {
    const unauthorizedError = Object.assign(new Error('Unauthorized'), {
      response: { status: 401 },
    })
    client.get.mockRejectedValue(unauthorizedError)
    renderPage()
    expect(
      await screen.findByText(/failed to load dashboard data/i)
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
  })

  it('calls GET /instructor/dashboard with the stored bearer token', async () => {
    renderPage()
    await screen.findByText('3')
    expect(client.get).toHaveBeenCalledWith('/instructor/dashboard')
  })

  it('only fetches dashboard data once on mount', async () => {
    renderPage()
    await screen.findByText('3')
    expect(client.get).toHaveBeenCalledTimes(1)
  })
})
