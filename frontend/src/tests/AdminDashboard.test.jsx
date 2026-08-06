import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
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
    <MemoryRouter>
      <NotificationProvider>
        <AdminDashboard />
      </NotificationProvider>
    </MemoryRouter>,
  )
}

describe('AdminDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders live platform stats without admin tool shortcut cards', async () => {
    client.get.mockImplementation((url) => {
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
    expect(screen.getByRole('navigation', { name: 'Admin shortcuts' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Instructor Accounts' })).toHaveAttribute(
      'href',
      '/admin/instructors',
    )
    expect(screen.getByRole('link', { name: 'Audit Logs' })).toHaveAttribute(
      'href',
      '/admin/audit-logs',
    )
    expect(screen.getByText('admin.instructor.create')).toBeInTheDocument()
    expect(screen.getByText('admin@example.com')).toBeInTheDocument()
  })

  it('retries stats with context=retry after a failed load', async () => {
    client.get.mockImplementation((url) => {
      if (url === '/admin/stats') {
        return Promise.reject({ response: { data: { detail: 'Stats unavailable' } } })
      }
      return Promise.resolve({ data: { logs: [] } })
    })

    renderDashboard()
    expect(await screen.findByText('Stats unavailable')).toBeInTheDocument()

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
      expect(screen.getByText('2')).toBeInTheDocument()
    })
  })

  it('shows feedback and retry when recent activity fails to load', async () => {
    client.get.mockImplementation((url) => {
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
        return Promise.reject({ response: { data: { detail: 'Activity unavailable' } } })
      }
      return Promise.reject(new Error(`unexpected ${url}`))
    })

    renderDashboard()

    expect(await screen.findByText('Activity unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry activity' })).toBeInTheDocument()

    client.get.mockImplementation((url) => {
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
        return Promise.resolve({
          data: {
            logs: [
              {
                audit_id: 21,
                action: 'auth.login.success',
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
      expect(screen.getByText('auth.login.success')).toBeInTheDocument()
      expect(screen.getByText('instructor@example.com')).toBeInTheDocument()
    })
  })

  it('shows feedback and retry when stats fail to load', async () => {
    client.get.mockImplementation((url) => {
      if (url === '/admin/stats') {
        return Promise.reject({ response: { data: { detail: 'Stats unavailable' } } })
      }
      return Promise.resolve({ data: { logs: [] } })
    })

    renderDashboard()

    expect(await screen.findByText('Stats unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry stats' })).toBeInTheDocument()

    client.get.mockImplementation((url) => {
      if (url === '/admin/stats') {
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
      expect(screen.getByText('2')).toBeInTheDocument()
    })
  })
})
