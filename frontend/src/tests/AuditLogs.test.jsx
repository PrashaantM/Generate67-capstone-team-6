import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import AuditLogs from '../pages/AuditLogs'
import client from '../api/client'

vi.mock('../api/client', () => ({
  default: { get: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const SAMPLE_LOGS = [
  {
    audit_id: 10,
    actor_user_id: 1,
    actor_email: 'admin@example.com',
    action: 'auth.login.success',
    target_type: 'user',
    target_id: 1,
    target_label: 'admin@example.com',
    success: true,
    details: 'admin',
    created_at: '2026-07-26T18:00:00Z',
  },
  {
    audit_id: 9,
    actor_user_id: null,
    actor_email: 'missing@example.com',
    action: 'auth.login.failure',
    target_type: null,
    target_id: null,
    target_label: null,
    success: false,
    details: 'unknown_email',
    created_at: '2026-07-26T17:55:00Z',
  },
]

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/audit-logs']}>
      <Routes>
        <Route path="/admin/audit-logs" element={<AuditLogs />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  client.get.mockResolvedValue({ data: { logs: SAMPLE_LOGS, count: 2 } })
})

it('loads and displays audit logs', async () => {
  renderPage()

  expect(await screen.findByRole('heading', { name: 'Audit Logs' })).toBeInTheDocument()
  expect(screen.getByText('auth.login.success')).toBeInTheDocument()
  expect(screen.getByText('auth.login.failure')).toBeInTheDocument()
  expect(screen.getByText('admin@example.com')).toBeInTheDocument()
  expect(screen.getByText('Success')).toBeInTheDocument()
  expect(screen.getByText('Failure')).toBeInTheDocument()
  expect(screen.getByText('2 shown')).toBeInTheDocument()

  expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
    params: { limit: 50 },
  })
})

it('filters by action preset', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })

  client.get.mockResolvedValue({
    data: { logs: [SAMPLE_LOGS[0]], count: 1 },
  })

  fireEvent.change(screen.getByLabelText('Filter by action'), {
    target: { value: 'auth.login.success' },
  })

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
      params: { limit: 50, action: 'auth.login.success' },
    })
  })
})

it('supports custom action filter and limit', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })

  fireEvent.change(screen.getByLabelText('Filter by action'), {
    target: { value: '__custom__' },
  })

  const customInput = await screen.findByLabelText('Custom action filter')
  fireEvent.change(customInput, { target: { value: 'exam.archive' } })
  fireEvent.change(screen.getByLabelText('Result limit'), {
    target: { value: '100' },
  })

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
      params: { limit: 100, action: 'exam.archive' },
    })
  })
})

it('shows an error state when the request fails', async () => {
  client.get.mockRejectedValue(new Error('network'))
  renderPage()

  expect(await screen.findByText('Failed to load audit logs.')).toBeInTheDocument()
  expect(screen.getByText('No audit logs match this filter.')).toBeInTheDocument()
})

it('refreshes on button click', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })
  expect(client.get).toHaveBeenCalledTimes(1)

  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledTimes(2)
  })
})
