import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchQuestionExamUsage } from '../api/client'
import ExamUsagePanel from '../components/questions/ExamUsagePanel'

vi.mock('../api/client', () => ({
  fetchQuestionExamUsage: vi.fn(),
}))

function renderPanel (props = {}) {
  return render(
    <MemoryRouter>
      <ExamUsagePanel bankId={7} questionId={10} {...props} />
    </MemoryRouter>
  )
}

function makeEntry (overrides = {}) {
  return {
    exam_id: 1,
    exam_title: 'Midterm Exam',
    exam_date: '2026-02-01',
    term: 'Winter',
    year: 2026,
    course_code: 'CS201',
    course_name: 'Data Structures & Algorithms',
    marks: 2,
    is_mandatory: false,
    response_count: 0,
    correct_percentage: null,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ExamUsagePanel', () => {
  it('shows a loading state before the request resolves', () => {
    fetchQuestionExamUsage.mockReturnValue(new Promise(() => {}))

    renderPanel()

    expect(screen.getByText('Loading exam usage...')).toBeInTheDocument()
  })

  it('shows an empty state when the question is unused', async () => {
    fetchQuestionExamUsage.mockResolvedValue([])

    renderPanel()

    expect(await screen.findByText('Not used on any exam yet.')).toBeInTheDocument()
  })

  it('shows an error state when the request fails', async () => {
    fetchQuestionExamUsage.mockRejectedValue(new Error('boom'))

    renderPanel()

    expect(await screen.findByText('Failed to load exam usage.')).toBeInTheDocument()
  })

  it('renders exam usage rows with course, marks, and a link to the exam', async () => {
    fetchQuestionExamUsage.mockResolvedValue([makeEntry()])

    renderPanel()

    expect(await screen.findByText('Midterm Exam')).toBeInTheDocument()
    expect(screen.getByText('CS201 · Data Structures & Algorithms')).toBeInTheDocument()
    expect(screen.getByText('2026 Winter')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('Feb 1, 2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Midterm Exam/ })).toHaveAttribute(
      'href',
      '/exams/1'
    )
  })

  it('shows "No data" when correct_percentage is null', async () => {
    fetchQuestionExamUsage.mockResolvedValue([makeEntry({ correct_percentage: null })])

    renderPanel()

    expect(await screen.findByText('No data')).toBeInTheDocument()
  })

  it('shows the correct percentage when results have been uploaded', async () => {
    fetchQuestionExamUsage.mockResolvedValue([
      makeEntry({ response_count: 4, correct_percentage: 75 }),
    ])

    renderPanel()

    expect(await screen.findByText('75%')).toBeInTheDocument()
  })

  it('shows a Mandatory badge only when the question is mandatory', async () => {
    fetchQuestionExamUsage.mockResolvedValue([makeEntry({ is_mandatory: true })])

    renderPanel()

    expect(await screen.findByText('Mandatory')).toBeInTheDocument()
  })

  it('caps the initial list at 3 entries and expands on "Show more"', async () => {
    const entries = [1, 2, 3, 4, 5].map(n =>
      makeEntry({ exam_id: n, exam_title: `Exam ${n}` })
    )
    fetchQuestionExamUsage.mockResolvedValue(entries)

    renderPanel()

    await screen.findByText('Exam 1')
    expect(screen.queryByText('Exam 4')).not.toBeInTheDocument()
    expect(screen.getByText('Show 2 more')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Show 2 more'))

    await waitFor(() => {
      expect(screen.getByText('Exam 4')).toBeInTheDocument()
      expect(screen.getByText('Exam 5')).toBeInTheDocument()
    })
  })

  describe('in a negative UTC offset timezone', () => {
    const originalTZ = process.env.TZ

    beforeEach(() => {
      // exam_date is a date-only value ("2026-02-01", no time/offset).
      // Parsing it with `new Date(value)` reads it as UTC midnight, which
      // is still Jan 31 west of UTC -- this pins the regression to a real
      // negative-offset zone (Pacific, matching this project's institution)
      // instead of relying on the CI runner's default TZ.
      process.env.TZ = 'America/Vancouver'
    })

    afterEach(() => {
      process.env.TZ = originalTZ
    })

    it('shows the exam_date\'s own calendar day, not the day before', async () => {
      fetchQuestionExamUsage.mockResolvedValue([makeEntry({ exam_date: '2026-02-01' })])

      renderPanel()

      expect(await screen.findByText('Feb 1, 2026')).toBeInTheDocument()
      expect(screen.queryByText('Jan 31, 2026')).not.toBeInTheDocument()
    })
  })
})
