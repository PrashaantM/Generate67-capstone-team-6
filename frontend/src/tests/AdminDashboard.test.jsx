import React from 'react'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminDashboard from '../pages/AdminDashboard'
import { NotificationProvider } from '../context/NotificationContext'
import client from '../api/client'

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn(),
  },
  setUnauthorizedHandler: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => error?.response?.data?.detail || fallback),
}))

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/admin']}>
      <NotificationProvider>
        <Routes>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/audit-logs" element={<div>Audit Logs Page</div>} />
        </Routes>
      </NotificationProvider>
    </MemoryRouter>,
  )
}

describe('AdminDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders live platform stats without admin tool shortcut cards', async () => {
    client.get.mockImplementation((url, config) => {
      if (url === '/admin/stats') {
        return Promise.resolve({
          data: {
            instructor_count: 4,
            pending_count: 1,
            active_count: 2,
            inactive_count: 1,
            active_course_count: 7,
            exam_count: 15,
            result_row_count: 120,
            audit_event_count: 42,
          },
        })
      }
      if (url === '/admin/audit-logs') {
        const action = config?.params?.action
        if (action === 'auth.login.success') {
          return Promise.resolve({
            data: {
              logs: [
                {
                  audit_id: 11,
                  action: 'auth.login.success',
                  actor_email: 'instructor@example.com',
                  details: 'instructor',
                  created_at: '2026-07-01T13:00:00Z',
                },
                {
                  audit_id: 10,
                  action: 'auth.login.success',
                  actor_email: 'admin@example.com',
                  details: 'admin',
                  created_at: '2026-07-01T12:30:00Z',
                },
              ],
            },
          })
        }
        return Promise.resolve({
          data: {
            logs: [
              {
                audit_id: 9,
                action: 'admin.instructor.create',
                actor_email: 'admin@example.com',
                created_at: '2026-07-01T12:00:00Z',
              },
            ],
          },
        })
      }
      return Promise.reject(new Error(`unexpected ${url}`))
    })

    renderDashboard()

    expect(screen.getByRole('heading', { name: 'Administrator Overview' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('4')).toBeInTheDocument()
      expect(screen.getByText('7')).toBeInTheDocument()
      expect(screen.getByText('42')).toBeInTheDocument()
      expect(screen.getByText('15')).toBeInTheDocument()
      expect(screen.getByText('120')).toBeInTheDocument()
    })
    expect(screen.getByText(/1 pending/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Admin tools' })).toBeNull()
    expect(screen.queryByText(/Platform usage and recent activity/i)).toBeNull()
    expect(screen.queryByRole('link', { name: /Privacy & Retention/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /Admin Accounts/ })).toBeNull()
    expect(screen.queryByText(/Privacy compliance/)).toBeNull()
    expect(screen.getByText('Instructor accounts').closest('a')).toBeNull()
    expect(screen.getByText('Audit events').closest('a')).toBeNull()
    // The Overview heading no longer carries Instructor Accounts / Audit Logs
    // shortcut buttons — those live in the sidebar nav only.
    expect(screen.queryByRole('navigation', { name: 'Admin shortcuts' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Instructor Accounts' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Audit Logs' })).toBeNull()
    expect(screen.getByText('admin.instructor.create')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Recent logins' })).toBeInTheDocument()
    expect(screen.getByText('instructor@example.com')).toBeInTheDocument()
    expect(screen.getAllByText('admin@example.com').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByRole('link', { name: 'View in audit logs' })).toBeNull()

    const recentLoginsCard = screen.getByRole('link', {
      name: 'Recent logins — view in Audit Logs',
    })

    // Clicking Refresh inside the card must not also navigate the card away.
    fireEvent.click(within(recentLoginsCard).getByRole('button', { name: 'Refresh' }))
    expect(screen.queryByText('Audit Logs Page')).toBeNull()

    fireEvent.click(recentLoginsCard)
    expect(await screen.findByText('Audit Logs Page')).toBeInTheDocument()
  })

  it('shows feedback and retry when recent activity fails to load', async () => {
    client.get.mockImplementation((url, config) => {
      if (url === '/admin/stats') {
        return Promise.resolve({
          data: {
            instructor_count: 1,
            pending_count: 0,
            active_count: 1,
            inactive_count: 0,
            active_course_count: 1,
            exam_count: 0,
            result_row_count: 0,
            audit_event_count: 0,
          },
        })
      }
      if (url === '/admin/audit-logs') {
        // Recent logins uses action=auth.login.success; keep that path healthy
        // so this test isolates the general recent-activity failure.
        if (config?.params?.action === 'auth.login.success') {
          return Promise.resolve({ data: { logs: [] } })
        }
        return Promise.reject({ response: { data: { detail: 'Activity unavailable' } } })
      }
      return Promise.reject(new Error(`unexpected ${url}`))
    })

    renderDashboard()

    expect(await screen.findByText('Activity unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry activity' })).toBeInTheDocument()

    client.get.mockImplementation((url, config) => {
      if (url === '/admin/stats') {
        return Promise.resolve({
          data: {
            instructor_count: 1,
            pending_count: 0,
            active_count: 1,
            inactive_count: 0,
            active_course_count: 1,
            exam_count: 0,
            result_row_count: 0,
            audit_event_count: 1,
          },
        })
      }
      if (url === '/admin/audit-logs') {
        if (config?.params?.action === 'auth.login.success') {
          return Promise.resolve({ data: { logs: [] } })
        }
        return Promise.resolve({
          data: {
            logs: [
              {
                audit_id: 21,
                action: 'course.create',
                actor_email: 'instructor@example.com',
                created_at: '2026-07-01T12:00:00Z',
              },
            ],
          },
        })
      }
      return Promise.reject(new Error(`unexpected ${url}`))
    })

    fireEvent.click(screen.getByRole('button', { name: 'Retry activity' }))
    await waitFor(() => {
      expect(screen.getByText('course.create')).toBeInTheDocument()
      expect(screen.getByText('instructor@example.com')).toBeInTheDocument()
    })
  })

  it('renders legitimate zero stats as "0", not an unavailable placeholder', async () => {
    client.get.mockImplementation((url) => {
      if (url === '/admin/stats') {
        return Promise.resolve({
          data: {
            instructor_count: 0,
            pending_count: 0,
            active_count: 0,
            inactive_count: 0,
            active_course_count: 0,
            exam_count: 0,
            result_row_count: 0,
            audit_event_count: 0,
          },
        })
      }
      return Promise.resolve({ data: { logs: [] } })
    })

    renderDashboard()

    const usage = await screen.findByRole('region', { name: 'System usage' })
    await waitFor(() => {
      expect(within(usage).getAllByText('0')).toHaveLength(5)
    })
    expect(within(usage).queryByText('—')).toBeNull()
    expect(within(usage).getByText(/0 pending/)).toBeInTheDocument()
  })

  it('falls back to a placeholder for missing, null, or malformed stat fields', async () => {
    client.get.mockImplementation((url) => {
      if (url === '/admin/stats') {
        return Promise.resolve({
          data: {
            instructor_count: 4,
            pending_count: 1,
            active_count: 2,
            inactive_count: 1,
            // active_course_count omitted entirely (partial response)
            exam_count: null,
            result_row_count: 'not-a-number',
            audit_event_count: 42,
          },
        })
      }
      return Promise.resolve({ data: { logs: [] } })
    })

    renderDashboard()

    const usage = await screen.findByRole('region', { name: 'System usage' })
    await waitFor(() => {
      expect(within(usage).getByText('4')).toBeInTheDocument()
    })
    expect(within(usage).getByText('42')).toBeInTheDocument()
    // Missing, null, and non-numeric fields all degrade to the same placeholder
    // rather than crashing or rendering "NaN"/"undefined".
    expect(within(usage).getAllByText('—')).toHaveLength(3)
    expect(within(usage).queryByText('NaN')).toBeNull()
  })

  it('shows a loading state before stats resolve, then replaces it with data', async () => {
    let resolveStats
    const pendingStats = new Promise((resolve) => {
      resolveStats = resolve
    })
    client.get.mockImplementation((url) => {
      if (url === '/admin/stats') return pendingStats
      return Promise.resolve({ data: { logs: [] } })
    })

    renderDashboard()

    const usage = screen.getByRole('region', { name: 'System usage' })
    expect(within(usage).getByText(/Loading…/)).toBeInTheDocument()
    expect(within(usage).getAllByText('—').length).toBeGreaterThan(0)

    resolveStats({
      data: {
        instructor_count: 3,
        pending_count: 0,
        active_count: 3,
        inactive_count: 0,
        active_course_count: 2,
        exam_count: 5,
        result_row_count: 9,
        audit_event_count: 1,
      },
    })

    await waitFor(() => {
      expect(within(usage).queryByText(/Loading…/)).toBeNull()
      expect(within(usage).getByText('3')).toBeInTheDocument()
    })
  })

  it('shows an error state with placeholders (not stale data) when stats fail, then recovers on retry', async () => {
    client.get.mockImplementation((url) => {
      if (url === '/admin/stats') {
        return Promise.reject({ response: { data: { detail: 'Stats unavailable' } } })
      }
      return Promise.resolve({ data: { logs: [] } })
    })

    renderDashboard()

    expect(await screen.findByText('Stats unavailable')).toBeInTheDocument()
    const usage = screen.getByRole('region', { name: 'System usage' })
    expect(within(usage).getAllByText('—').length).toBe(5)
    expect(within(usage).getByText('Unavailable')).toBeInTheDocument()

    client.get.mockImplementation((url, config) => {
      if (url === '/admin/stats') {
        expect(config?.params?.context).toBe('retry')
        return Promise.resolve({
          data: {
            instructor_count: 2,
            pending_count: 0,
            active_count: 2,
            inactive_count: 0,
            active_course_count: 1,
            exam_count: 1,
            result_row_count: 0,
            audit_event_count: 3,
          },
        })
      }
      return Promise.resolve({ data: { logs: [] } })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Retry stats' }))
    await waitFor(() => {
      expect(screen.queryByText('Stats unavailable')).toBeNull()
      expect(within(usage).getByText('2')).toBeInTheDocument()
    })
  })
})
