import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import AdminAccounts from '../pages/AdminAccounts'
import { AuthProvider } from '../context/AuthContext'
import client from '../api/client'

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

function makeJwt(payload) {
  const enc = (obj) =>
    btoa(JSON.stringify(obj))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.fakesig`
}

const VALID_TOKEN = makeJwt({
  sub: '1',
  role: 'admin',
  exp: Math.floor(Date.now() / 1000) + 3600,
})

const GOD_USER = {
  first_name: 'Root',
  last_name: 'Admin',
  email: 'admin@example.com',
  role: 'admin',
  is_god_admin: true,
}

const ADMINS = [
  {
    user_id: 1,
    first_name: 'Root',
    last_name: 'Admin',
    email: 'admin@example.com',
    role: 'admin',
    is_active: true,
    department: null,
    last_login: null,
    created_at: '2026-01-01T00:00:00',
    activated_at: '2026-01-01T00:00:00',
    is_god_admin: true,
  },
  {
    user_id: 9,
    first_name: 'Pat',
    last_name: 'Lee',
    email: 'pat.lee@example.com',
    role: 'admin',
    is_active: true,
    department: null,
    last_login: null,
    created_at: '2026-07-01T00:00:00',
    activated_at: null,
    is_god_admin: false,
  },
]

function seedGodSession() {
  sessionStorage.setItem('token', VALID_TOKEN)
  sessionStorage.setItem('role', 'admin')
  sessionStorage.setItem('user', JSON.stringify(GOD_USER))
}

function seedNonGodSession() {
  sessionStorage.setItem('token', VALID_TOKEN)
  sessionStorage.setItem('role', 'admin')
  sessionStorage.setItem(
    'user',
    JSON.stringify({ ...GOD_USER, email: 'other@example.com', is_god_admin: false }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/admins']}>
      <AuthProvider>
        <Routes>
          <Route path="/admin/admins" element={<AdminAccounts />} />
          <Route path="/dashboard" element={<h1>Dashboard</h1>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  client.get.mockResolvedValue({ data: ADMINS })
})

it('redirects non god admins to the dashboard', async () => {
  seedNonGodSession()
  renderPage()
  expect(await screen.findByText('Dashboard')).toBeInTheDocument()
})

it('renders admin accounts for the god admin', async () => {
  seedGodSession()
  renderPage()
  expect(await screen.findByText('Admin Accounts')).toBeInTheDocument()
  expect(screen.getByText('Root Admin (God)')).toBeInTheDocument()
  expect(screen.getByText('Pat Lee')).toBeInTheDocument()
})

it('shows Resend Activation for pending invited admins', async () => {
  seedGodSession()
  renderPage()
  const row = await screen.findByText('Pat Lee')
  const tr = row.closest('tr')
  expect(within(tr).getByText('Pending')).toBeInTheDocument()
  expect(within(tr).getByRole('button', { name: /resend activation/i })).toBeInTheDocument()
})

it('invites an admin without sending is_active in the payload', async () => {
  seedGodSession()
  client.post.mockResolvedValueOnce({
    data: {
      ...ADMINS[1],
      user_id: 10,
      email: 'new.admin@example.com',
      first_name: 'New',
      last_name: 'Admin',
      activation_email_sent: true,
    },
  })

  renderPage()
  await screen.findByText('Admin Accounts')
  fireEvent.click(screen.getByRole('button', { name: /invite admin/i }))

  fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'New' } })
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Admin' } })
  fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'new.admin@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: /send invite/i }))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/admin/admins', {
      first_name: 'New',
      last_name: 'Admin',
      email: 'new.admin@example.com',
      department: null,
    })
  })

  expect(await screen.findByText(/invite sent to new.admin@example.com/i)).toBeInTheDocument()
})

it('shows a duplicate email error when invite returns 409', async () => {
  seedGodSession()
  client.post.mockRejectedValueOnce({
    response: {
      status: 409,
      data: { detail: 'An account with this email already exists' },
    },
  })

  renderPage()
  await screen.findByText('Admin Accounts')
  fireEvent.click(screen.getByRole('button', { name: /invite admin/i }))

  fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Dup' } })
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Admin' } })
  fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'pat.lee@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: /send invite/i }))

  expect(
    await screen.findByText('An account with this email already exists'),
  ).toBeInTheDocument()
})

it('shows a notice when invite succeeds but activation email fails', async () => {
  seedGodSession()
  client.post.mockResolvedValueOnce({
    data: {
      ...ADMINS[1],
      user_id: 11,
      email: 'email.fail@example.com',
      first_name: 'Email',
      last_name: 'Fail',
      activation_email_sent: false,
    },
  })

  renderPage()
  await screen.findByText('Admin Accounts')
  fireEvent.click(screen.getByRole('button', { name: /invite admin/i }))

  fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Email' } })
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Fail' } })
  fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'email.fail@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: /send invite/i }))

  expect(
    await screen.findByText(/activation email to email.fail@example.com failed to send/i),
  ).toBeInTheDocument()
})

it('resends activation and shows success notice', async () => {
  seedGodSession()
  client.post.mockResolvedValueOnce({
    data: { activation_email_sent: true },
  })

  renderPage()
  const row = await screen.findByText('Pat Lee')
  fireEvent.click(within(row.closest('tr')).getByRole('button', { name: /resend activation/i }))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/admin/admins/9/resend-activation')
  })
  expect(
    await screen.findByText(/activation email resent to pat.lee@example.com/i),
  ).toBeInTheDocument()
})

it('shows failure notice when resend email delivery fails', async () => {
  seedGodSession()
  client.post.mockResolvedValueOnce({
    data: { activation_email_sent: false },
  })

  renderPage()
  const row = await screen.findByText('Pat Lee')
  fireEvent.click(within(row.closest('tr')).getByRole('button', { name: /resend activation/i }))

  expect(
    await screen.findByText(/email to pat.lee@example.com failed to send/i),
  ).toBeInTheDocument()
})
