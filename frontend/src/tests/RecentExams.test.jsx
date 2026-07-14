import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, describe, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import RecentExams from '../components/dashboard/RecentExams'
import { fetchExams } from '../api/client'

const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('../api/client', () => ({
  default: { get: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
  fetchExams: vi.fn(),
}))

const MIXED_EXAMS = [
  { exam_id: 1, exam_title: 'Old Draft', status: 'draft' },
  { exam_id: 5, exam_title: 'Recent Finalized', status: 'finalized' },
  { exam_id: 3, exam_title: 'Archived Exam', status: 'archived' },
  { exam_id: 4, exam_title: 'Newer Finalized', status: 'finalized' },
  { exam_id: 2, exam_title: 'New Draft', status: 'draft' },
]

function renderComponent() {
  render(
    <MemoryRouter>
      <RecentExams />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockNavigate.mockReset()
  fetchExams.mockResolvedValue({ data: MIXED_EXAMS })
})

// selection rules

describe('selection rules', () => {
  it('requests a bounded collection instead of the full unfiltered history', async () => {
    renderComponent()
    await waitFor(() => expect(fetchExams).toHaveBeenCalledTimes(1))
    const [filters] = fetchExams.mock.calls[0]
    expect(filters?.limit).toBeGreaterThan(0)
  })

  it('excludes archived exams', async () => {
    renderComponent()
    await screen.findByText('Old Draft')
    expect(screen.queryByText('Archived Exam')).not.toBeInTheDocument()
  })

  function renderedTitlesInOrder () {
    return screen
      .getAllByRole('button', { name: /^view exam:/i })
      .map((row) => row.getAttribute('aria-label').replace(/^View exam: /, ''))
  }

  it('lists drafts before non-draft exams', async () => {
    renderComponent()
    await screen.findByText('Old Draft')
    const titles = renderedTitlesInOrder()
    const draftIndices = titles
      .map((title, index) => ({ title, index }))
      .filter(({ title }) => title.includes('Draft'))
      .map(({ index }) => index)
    const nonDraftIndices = titles
      .map((title, index) => ({ title, index }))
      .filter(({ title }) => title.includes('Finalized'))
      .map(({ index }) => index)
    expect(Math.max(...draftIndices)).toBeLessThan(Math.min(...nonDraftIndices))
  })

  it('orders same-status exams by most recent (highest exam_id) first', async () => {
    renderComponent()
    await screen.findByText('New Draft')
    expect(renderedTitlesInOrder()).toEqual([
      'New Draft', 'Old Draft', 'Recent Finalized', 'Newer Finalized',
    ])
  })

  it('renders every non-archived exam returned, not just a fixed handful', async () => {
    const manyExams = Array.from({ length: 12 }, (_, i) => ({
      exam_id: i + 1,
      exam_title: `Exam ${i + 1}`,
      status: 'finalized',
    }))
    fetchExams.mockResolvedValue({ data: manyExams })
    renderComponent()
    await screen.findByText('Exam 1')
    manyExams.forEach((exam) => {
      expect(screen.getByText(exam.exam_title)).toBeInTheDocument()
    })
  })
})

// loading state

describe('loading state', () => {
  it('shows loading skeleton while fetch is pending', () => {
    fetchExams.mockReturnValue(new Promise(() => {}))
    renderComponent()
    expect(screen.getByLabelText('Loading recent exams')).toBeInTheDocument()
  })

  it('hides skeleton after successful load', async () => {
    renderComponent()
    await screen.findByText('Old Draft')
    expect(screen.queryByLabelText('Loading recent exams')).not.toBeInTheDocument()
  })
})

// populated state

describe('populated state', () => {
  it('renders the section heading', async () => {
    renderComponent()
    expect(await screen.findByRole('heading', { name: /recent & draft exams/i })).toBeInTheDocument()
  })

  it('shows a status badge per exam', async () => {
    renderComponent()
    await screen.findByText('Old Draft')
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0)
  })

  it('navigates to exam detail on row click', async () => {
    renderComponent()
    const row = await screen.findByRole('button', { name: /view exam: old draft/i })
    fireEvent.click(row)
    expect(mockNavigate).toHaveBeenCalledWith('/exams/1')
  })

  it('navigates to exams list when "View all" is clicked', async () => {
    renderComponent()
    const link = await screen.findByRole('button', { name: /view all/i })
    fireEvent.click(link)
    expect(mockNavigate).toHaveBeenCalledWith('/exams')
  })
})

// empty state

describe('empty state', () => {
  beforeEach(() => {
    fetchExams.mockResolvedValue({ data: [] })
  })

  it('shows empty state when there are no eligible exams', async () => {
    renderComponent()
    expect(await screen.findByText('No exams yet')).toBeInTheDocument()
  })

  it('shows empty state when only archived exams exist', async () => {
    fetchExams.mockResolvedValue({
      data: [{ exam_id: 9, exam_title: 'Only Archived', status: 'archived' }],
    })
    renderComponent()
    expect(await screen.findByText('No exams yet')).toBeInTheDocument()
  })
})

// error state

describe('error state', () => {
  beforeEach(() => {
    fetchExams.mockRejectedValue(new Error('Network error'))
  })

  it('shows error message on fetch failure', async () => {
    renderComponent()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(/failed to load recent exams/i)).toBeInTheDocument()
  })

  it('clicking Retry re-fetches exams', async () => {
    fetchExams
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce({ data: MIXED_EXAMS })

    renderComponent()
    const retryBtn = await screen.findByRole('button', { name: /retry/i })
    fireEvent.click(retryBtn)
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByText('Old Draft')).toBeInTheDocument()
  })
})
