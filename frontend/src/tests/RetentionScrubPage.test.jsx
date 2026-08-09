import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import RetentionScrubPage from '../pages/RetentionScrubPage'
import client from '../api/client'

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
  getBackendErrorMessage: (_err, fallback) => fallback,
}))

beforeEach(() => {
  vi.clearAllMocks()
  client.get.mockResolvedValue({
    data: {
      policy: {
        student_pii_retention_months: 12,
        notes: 'Student name and email can be cleared after an offering ends.',
      },
      inventory: {
        students_total: 10,
        students_with_name: 8,
        students_with_email: 7,
        offerings_eligible_for_scrub: 2,
        students_with_pii_on_eligible_offerings: 3,
      },
    },
  })
})

function renderPage() {
  render(
    <MemoryRouter>
      <RetentionScrubPage />
    </MemoryRouter>,
  )
}

it('loads retention overview inventory', async () => {
  renderPage()
  expect(await screen.findByRole('heading', { name: 'Data retention' })).toBeInTheDocument()
  expect(screen.getByText('10')).toBeInTheDocument()
  expect(screen.getByText('Legal notice')).toHaveAttribute('href', '/admin/privacy')
})

it('anonymizes a student after confirm', async () => {
  window.confirm = vi.fn(() => true)
  client.post.mockResolvedValueOnce({
    data: { student_number: '12345678', rows_updated: 1 },
  })

  renderPage()
  await screen.findByRole('heading', { name: 'Data retention' })

  fireEvent.change(screen.getByLabelText('Student number'), {
    target: { value: '12345678' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Anonymize student' }))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/admin/retention/anonymize-student', {
      student_number: '12345678',
      email: null,
    })
  })
  expect(await screen.findByText(/Cleared PII for student 12345678/i)).toBeInTheDocument()
})

it('runs a dry-run scrub for an offering', async () => {
  client.post.mockResolvedValueOnce({
    data: { message: 'Dry run: would scrub 1 student(s); skipped 0 still on a recent offering.' },
  })

  renderPage()
  await screen.findByRole('heading', { name: 'Data retention' })

  fireEvent.change(screen.getByLabelText('Offering ID'), { target: { value: '9' } })
  fireEvent.click(screen.getByRole('button', { name: 'Dry run' }))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/admin/retention/scrub-offering', {
      offering_id: 9,
      dry_run: true,
      force: false,
    })
  })
  expect(await screen.findByText(/Dry run: would scrub 1/i)).toBeInTheDocument()
})
