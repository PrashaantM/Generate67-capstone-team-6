import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, afterEach, vi } from 'vitest'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import AuditLogs from '../pages/AuditLogs'
import client from '../api/client'
import { formatAuditTimestamp } from '../utils/datetime'
import { NotificationProvider } from '../context/NotificationContext'

vi.mock('../api/client', () => ({
  default: { get: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => error?.response?.data?.detail || fallback),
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

function renderPage(initialEntry = '/admin/audit-logs') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <NotificationProvider>
        <Routes>
          <Route path="/admin/audit-logs" element={<AuditLogs />} />
        </Routes>
      </NotificationProvider>
    </MemoryRouter>,
  )
}

function mockLogsResponse(logs, { total = logs.length, limit = 50, offset = 0 } = {}) {
  return {
    data: {
      logs,
      count: logs.length,
      total,
      limit,
      offset,
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  client.get.mockResolvedValue(mockLogsResponse(SAMPLE_LOGS))
})

afterEach(() => {
  vi.useRealTimers()
})

it('loads and displays audit logs', async () => {
  renderPage()

  expect(await screen.findByRole('heading', { name: 'Audit Logs' })).toBeInTheDocument()
  expect(screen.getByText('auth.login.success')).toBeInTheDocument()
  expect(screen.getByText('auth.login.failure')).toBeInTheDocument()
  expect(screen.getByText('admin@example.com')).toBeInTheDocument()
  expect(screen.getByText('Success')).toBeInTheDocument()
  expect(screen.getByText('Failure')).toBeInTheDocument()
  expect(screen.getByText('1–2 of 2')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()

  expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
    params: { limit: 50, offset: 0 },
    signal: expect.any(AbortSignal),
  })
})

it('filters by actor email', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })

  client.get.mockResolvedValue(mockLogsResponse([SAMPLE_LOGS[0]]))
  fireEvent.change(screen.getByLabelText('Filter by actor email'), {
    target: { value: 'admin@' },
  })

  await vi.advanceTimersByTimeAsync(350)

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
      params: { limit: 50, offset: 0, actor_email: 'admin@' },
      signal: expect.any(AbortSignal),
    })
  })
  vi.useRealTimers()
})

it('filters by action preset', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })

  client.get.mockResolvedValue(mockLogsResponse([SAMPLE_LOGS[0]]))

  fireEvent.change(screen.getByLabelText('Filter by action'), {
    target: { value: 'auth.login.success' },
  })

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
      params: { limit: 50, offset: 0, action: 'auth.login.success' },
      signal: expect.any(AbortSignal),
    })
  })
})

it('waits for custom action text before fetching', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })
  const initialCalls = client.get.mock.calls.length

  fireEvent.change(screen.getByLabelText('Filter by action'), {
    target: { value: '__custom__' },
  })

  expect(await screen.findByText('Enter a custom action')).toBeInTheDocument()
  expect(client.get.mock.calls.length).toBe(initialCalls)

  const customInput = await screen.findByLabelText('Custom action filter')
  fireEvent.change(customInput, { target: { value: 'exam.delete' } })
  fireEvent.change(screen.getByLabelText('Result limit'), {
    target: { value: '100' },
  })

  await waitFor(
    () => {
      expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
        params: { limit: 100, offset: 0, action: 'exam.delete' },
        signal: expect.any(AbortSignal),
      })
    },
    { timeout: 1500 },
  )
})

it('pages forward with Next when more rows exist', async () => {
  client.get.mockResolvedValue(
    mockLogsResponse(SAMPLE_LOGS, { total: 75, limit: 50, offset: 0 }),
  )
  renderPage()
  await screen.findByText('1–2 of 75')

  client.get.mockResolvedValue(
    mockLogsResponse([SAMPLE_LOGS[0]], { total: 75, limit: 50, offset: 50 }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
      params: { limit: 50, offset: 50 },
      signal: expect.any(AbortSignal),
    })
  })
  expect(await screen.findByText('51–51 of 75')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled()
})

it('resets offset when custom action text changes on a later page', async () => {
  client.get.mockResolvedValue(
    mockLogsResponse(SAMPLE_LOGS, { total: 75, limit: 50, offset: 0 }),
  )
  renderPage()
  await screen.findByText('1–2 of 75')

  client.get.mockResolvedValue(
    mockLogsResponse([SAMPLE_LOGS[0]], { total: 75, limit: 50, offset: 50 }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByText('51–51 of 75')

  fireEvent.change(screen.getByLabelText('Filter by action'), {
    target: { value: '__custom__' },
  })
  client.get.mockResolvedValue(
    mockLogsResponse([SAMPLE_LOGS[0]], { total: 3, limit: 50, offset: 0 }),
  )
  fireEvent.change(await screen.findByLabelText('Custom action filter'), {
    target: { value: 'exam.delete' },
  })

  await waitFor(
    () => {
      expect(client.get).toHaveBeenCalledWith('/admin/audit-logs', {
        params: { limit: 50, offset: 0, action: 'exam.delete' },
        signal: expect.any(AbortSignal),
      })
    },
    { timeout: 1500 },
  )
})

it('shows an error state when the request fails', async () => {
  client.get.mockRejectedValue(new Error('network'))
  renderPage()

  expect(await screen.findByText('Could not load audit logs. Please try again.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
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

it('filters by time preset', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })

  client.get.mockResolvedValue(mockLogsResponse([SAMPLE_LOGS[0]]))
  fireEvent.change(screen.getByLabelText('Filter by time'), {
    target: { value: '24h' },
  })

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith(
      '/admin/audit-logs',
      expect.objectContaining({
        params: expect.objectContaining({
          limit: 50,
          offset: 0,
          created_after: expect.any(String),
        }),
        signal: expect.any(AbortSignal),
      }),
    )
  })
})

it('shows recent logins with login action and last-24h filter', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })

  client.get.mockResolvedValue(mockLogsResponse([SAMPLE_LOGS[0]]))
  fireEvent.click(screen.getByRole('button', { name: 'Recent logins' }))

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith(
      '/admin/audit-logs',
      expect.objectContaining({
        params: expect.objectContaining({
          action: 'auth.login.success',
          success: true,
          created_after: expect.any(String),
        }),
        signal: expect.any(AbortSignal),
      }),
    )
  })
  expect(screen.getByLabelText('Filter by action')).toHaveValue('auth.login.success')
  expect(screen.getByLabelText('Filter by time')).toHaveValue('24h')
})

it('initializes filters from Overview recent-login URL params', async () => {
  renderPage('/admin/audit-logs?action=auth.login.success&success=true&time=7d')

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith(
      '/admin/audit-logs',
      expect.objectContaining({
        params: expect.objectContaining({
          action: 'auth.login.success',
          success: true,
          created_after: expect.any(String),
        }),
        signal: expect.any(AbortSignal),
      }),
    )
  })
  expect(screen.getByLabelText('Filter by action')).toHaveValue('auth.login.success')
  expect(screen.getByLabelText('Filter by result')).toHaveValue('true')
  expect(screen.getByLabelText('Filter by time')).toHaveValue('7d')
})

it('includes Create admin in the action preset list', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })
  expect(screen.getByRole('option', { name: 'Create admin' })).toHaveValue('admin.admin.create')
})

it('sends custom from/to time range', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })

  fireEvent.change(screen.getByLabelText('Filter by time'), {
    target: { value: 'custom' },
  })
  const fromInput = await screen.findByLabelText('Filter from time')
  const toInput = screen.getByLabelText('Filter to time')

  client.get.mockResolvedValue(mockLogsResponse([SAMPLE_LOGS[0]]))
  fireEvent.change(fromInput, { target: { value: '2026-07-26T10:00' } })
  fireEvent.change(toInput, { target: { value: '2026-07-26T20:00' } })

  await waitFor(() => {
    expect(client.get).toHaveBeenCalledWith(
      '/admin/audit-logs',
      expect.objectContaining({
        params: expect.objectContaining({
          created_after: expect.any(String),
          created_before: expect.any(String),
        }),
        signal: expect.any(AbortSignal),
      }),
    )
  })
})

it('blocks inverted custom ranges before calling the API', async () => {
  renderPage()
  await screen.findByRole('heading', { name: 'Audit Logs' })

  fireEvent.change(screen.getByLabelText('Filter by time'), {
    target: { value: 'custom' },
  })
  const fromInput = await screen.findByLabelText('Filter from time')
  const toInput = screen.getByLabelText('Filter to time')
  await waitFor(() => expect(client.get).toHaveBeenCalled())
  client.get.mockClear()

  fireEvent.change(fromInput, { target: { value: '2026-07-26T20:00' } })
  fireEvent.change(toInput, { target: { value: '2026-07-26T10:00' } })

  expect(await screen.findByText(/From must be earlier than or equal to To/i)).toBeInTheDocument()
  const requestedInvertedWindow = client.get.mock.calls.some(([, options]) => {
    const params = options?.params || {}
    return params.created_after && params.created_before
  })
  expect(requestedInvertedWindow).toBe(false)
})

it('treats naive timestamps as UTC', () => {
  const formatted = formatAuditTimestamp('2026-07-26 18:00:00')
  expect(formatted).toBe(formatAuditTimestamp('2026-07-26T18:00:00Z'))
})
