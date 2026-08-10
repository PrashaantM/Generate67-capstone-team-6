import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { it, describe, expect, beforeEach, vi } from 'vitest'
import TaAccounts from '../pages/TaAccounts'
import client from '../api/client'
import { NotificationProvider } from '../context/NotificationContext'
import NotificationViewport from '../components/common/NotificationViewport'

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => error?.response?.data?.detail || fallback),
}))

function renderPage () {
  return render(
    <NotificationProvider>
      <TaAccounts />
      <NotificationViewport />
    </NotificationProvider>
  )
}

const TAS = [
  {
    user_id: 12,
    first_name: 'Riya',
    last_name: 'Patel',
    email: 'riya@univ.edu',
    role: 'ta',
    is_active: true,
    department: 'Computer Science',
    last_login: '2026-08-01T00:00:00',
    created_at: '2026-01-01T00:00:00',
    activated_at: '2026-01-01T00:05:00',
  },
  {
    user_id: 13,
    first_name: 'Sam',
    last_name: 'Lee',
    email: 'sam@univ.edu',
    role: 'ta',
    is_active: true,
    department: null,
    last_login: null,
    created_at: '2026-02-01T00:00:00',
    activated_at: null,
  },
  {
    user_id: 14,
    first_name: 'Jo',
    last_name: 'Kim',
    email: 'jo@univ.edu',
    role: 'ta',
    is_active: false,
    department: null,
    last_login: null,
    created_at: '2026-03-01T00:00:00',
    activated_at: '2026-03-01T00:05:00',
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  client.get.mockResolvedValue({ data: TAS })
})

it('renders page title without the old hardcoded subtitle', async () => {
  renderPage()
  expect(await screen.findByText('Teaching Assistant Accounts')).toBeInTheDocument()
  expect(screen.queryByText(/Create, identify, activate, and deactivate TA accounts/)).toBeNull()
})

it('renders TA accounts with styled status badges', async () => {
  renderPage()
  const row = (await screen.findByText('Riya Patel')).closest('tr')
  const badge = within(row).getByText('Active')
  expect(badge.className).toMatch(/badge/)
})

it('shows Pending badge and a Resend Activation action for never-activated TAs', async () => {
  renderPage()
  const row = (await screen.findByText('Sam Lee')).closest('tr')
  expect(within(row).getByText('Pending')).toBeInTheDocument()
  expect(within(row).getByRole('button', { name: 'Resend Activation' })).toBeInTheDocument()
})

it('deactivating flips the row to Inactive with an Activate button', async () => {
  renderPage()
  const row = (await screen.findByText('Riya Patel')).closest('tr')

  client.patch.mockResolvedValueOnce({
    data: { ...TAS[0], is_active: false },
  })

  fireEvent.click(within(row).getByRole('button', { name: 'Deactivate' }))

  await waitFor(() => {
    expect(client.patch).toHaveBeenCalledWith('/admin/tas/12', { is_active: false })
  })
  await waitFor(() => {
    expect(within(row).getByText('Inactive')).toBeInTheDocument()
  })
  expect(within(row).getByRole('button', { name: 'Activate' })).toBeInTheDocument()
})

it('reactivating an inactive TA flips the row to Active with a Deactivate button', async () => {
  renderPage()
  const row = (await screen.findByText('Jo Kim')).closest('tr')

  client.patch.mockResolvedValueOnce({
    data: { ...TAS[2], is_active: true },
  })

  fireEvent.click(within(row).getByRole('button', { name: 'Activate' }))

  await waitFor(() => {
    expect(client.patch).toHaveBeenCalledWith('/admin/tas/14', { is_active: true })
  })
  await waitFor(() => {
    expect(within(row).getByText('Active')).toBeInTheDocument()
  })
  expect(within(row).getByRole('button', { name: 'Deactivate' })).toBeInTheDocument()
})

it('shows an error message when the account list fails to load', async () => {
  client.get.mockRejectedValueOnce({ response: { data: { detail: 'boom' } } })
  renderPage()
  expect(await screen.findByText('boom')).toBeInTheDocument()
})

it('shows success feedback when a TA is created and the activation email is sent', async () => {
  client.post.mockResolvedValueOnce({
    data: {
      user_id: 99,
      first_name: 'New',
      last_name: 'Ta',
      email: 'new.ta@univ.edu',
      role: 'ta',
      is_active: true,
      department: null,
      last_login: null,
      created_at: '2026-08-09T00:00:00',
      activated_at: null,
      activation_email_sent: true,
    },
  })

  renderPage()
  fireEvent.change(screen.getByLabelText(/First name/i), { target: { value: 'New' } })
  fireEvent.change(screen.getByLabelText(/Last name/i), { target: { value: 'Ta' } })
  fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'new.ta@univ.edu' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

  expect(await screen.findByText(/Activation link sent to new.ta@univ.edu/i)).toBeInTheDocument()
  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/admin/tas', expect.objectContaining({
      email: 'new.ta@univ.edu',
    }))
  })
})
