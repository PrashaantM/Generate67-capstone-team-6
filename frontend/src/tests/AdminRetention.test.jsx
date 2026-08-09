import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminRetention from '../pages/AdminRetention'
import { NotificationProvider } from '../context/NotificationContext'
import client from '../api/client'

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  getBackendErrorMessage: vi.fn((error, fallback) => error?.response?.data?.detail || fallback),
}))

const OVERVIEW = {
  policy: {
    student_pii_retention_months: 12,
    eligibility_rule: 'All linked offerings must be outside the retention window.',
    fields_removed: ['student_number', 'first_name', 'last_name', 'email'],
    history_retained: ['student_id', 'anonymous_id', 'exam_results'],
  },
  inventory: {
    students_total: 10,
    students_with_pii: 8,
    students_scrubbed: 2,
    students_currently_eligible: 3,
    offerings_total: 5,
    offerings_currently_eligible: 2,
  },
}

const STUDENT = {
  student_id: 7,
  anonymous_id: 'STU-ABCDEF0123456789ABCDEF01',
  eligible: true,
  already_scrubbed: false,
  pii_scrubbed_at: null,
  fields_to_remove: ['student_number', 'first_name', 'last_name', 'email'],
  retained_data: ['student_id', 'anonymous_id', 'exam_results'],
  reason: 'All linked offerings are outside the retention window.',
  offerings: [{
    offering_id: 11,
    end_date: '2024-01-15',
    eligible_on: '2025-01-15',
    eligible: true,
    reason: 'Retention window has elapsed.',
  }],
}

const OFFERING = {
  offering_id: 11,
  end_date: '2024-01-15',
  eligible_on: '2025-01-15',
  eligible: true,
  reason: 'Retention window has elapsed.',
  students_total: 2,
  students_eligible: 1,
  students_already_scrubbed: 0,
  students_skipped: 1,
  students: [
    {
      anonymous_id: 'STU-ABCDEF0123456789ABCDEF01',
      eligible: true,
      already_scrubbed: false,
      fields_to_remove: ['student_number', 'email'],
      reason: 'Eligible.',
    },
    {
      anonymous_id: 'STU-111111111111111111111111',
      eligible: false,
      already_scrubbed: false,
      fields_to_remove: ['student_number'],
      reason: 'Recent linked offering.',
    },
  ],
}

function renderPage() {
  return render(
    <NotificationProvider>
      <AdminRetention />
    </NotificationProvider>,
  )
}

describe('AdminRetention', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(window, 'confirm', {
      configurable: true,
      writable: true,
      value: vi.fn(() => true),
    })
    client.get.mockResolvedValue({ data: OVERVIEW })
  })

  it('renders retention policy and inventory', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Privacy & Retention' })).toBeInTheDocument()
    expect(await screen.findByText('12 month policy')).toBeInTheDocument()
    expect(screen.getByText(/student_number, first_name, last_name, email/)).toBeInTheDocument()
    expect(client.get).toHaveBeenCalledWith('/admin/retention/overview')
  })

  it('previews and executes student retention using only canonical identity', async () => {
    client.post
      .mockResolvedValueOnce({ data: STUDENT })
      .mockResolvedValueOnce({ data: { scrubbed: true, message: 'Student PII scrubbed.' } })
      .mockResolvedValueOnce({ data: { ...STUDENT, already_scrubbed: true, fields_to_remove: [] } })

    renderPage()
    await screen.findByText('12 month policy')
    fireEvent.change(screen.getByLabelText('Anonymous ID'), {
      target: { value: 'stu-abcdef0123456789abcdef01' },
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[0])

    expect(await screen.findByText(STUDENT.anonymous_id)).toBeInTheDocument()
    expect(screen.queryByText('90000007')).toBeNull()
    expect(screen.queryByText('Ada')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm & scrub student PII' }))
    await waitFor(() => {
      expect(client.post).toHaveBeenCalledWith('/admin/retention/student/execute', {
        anonymous_id: STUDENT.anonymous_id,
        confirm: true,
      })
    })
  })

  it('shows eligible and skipped canonical identities in offering preview', async () => {
    client.post.mockResolvedValueOnce({ data: OFFERING })
    renderPage()
    await screen.findByText('12 month policy')
    fireEvent.change(screen.getByLabelText('Offering ID'), { target: { value: '11' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[1])

    const preview = await screen.findByRole('region', { name: 'Offering retention preview' })
    expect(within(preview).getByText('Offering 11')).toBeInTheDocument()
    expect(within(preview).getByText('STU-ABCDEF0123456789ABCDEF01')).toBeInTheDocument()
    expect(within(preview).getByText('STU-111111111111111111111111')).toBeInTheDocument()
    expect(screen.queryByText(/@example/)).toBeNull()
  })

  it('does not offer execution for an ineligible student', async () => {
    client.post.mockResolvedValueOnce({ data: { ...STUDENT, eligible: false, reason: 'Recent linked offering.' } })
    renderPage()
    await screen.findByText('12 month policy')
    fireEvent.change(screen.getByLabelText('Anonymous ID'), { target: { value: STUDENT.anonymous_id } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[0])
    expect(await screen.findByText('Recent linked offering.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirm & scrub student PII' })).toBeNull()
  })
})
