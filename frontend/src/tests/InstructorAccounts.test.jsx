import React from "react"
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { it, describe, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import InstructorAccounts from '../pages/InstructorAccounts'
import { AuthProvider } from '../context/AuthContext'
import { NotificationProvider } from '../context/NotificationContext'
import client from '../api/client'

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => error?.response?.data?.detail || fallback),
}))

const INSTRUCTORS = [
  {
    user_id: 2,
    first_name: 'Sarah',
    last_name: 'Chen',
    email: 's.chen@univ.edu',
    role: 'instructor',
    is_active: true,
    department: 'Computer Science',
    last_login: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    created_at: '2026-01-01T00:00:00',
    activated_at: '2026-01-01T00:05:00',
  },
  {
    user_id: 3,
    first_name: 'Tom',
    last_name: 'Nguyen',
    email: 't.nguyen@univ.edu',
    role: 'instructor',
    is_active: true,
    department: 'Computer Science',
    last_login: null,
    created_at: '2026-05-01T00:00:00',
    activated_at: null,
  },
  {
    user_id: 4,
    first_name: 'Linda',
    last_name: 'Wu',
    email: 'l.wu@univ.edu',
    role: 'instructor',
    is_active: false,
    department: null,
    last_login: null,
    created_at: '2026-02-01T00:00:00',
    activated_at: null,
  },
]

function renderPage() {
  render(
    <MemoryRouter>
      <NotificationProvider>
        <AuthProvider>
          <InstructorAccounts />
        </AuthProvider>
      </NotificationProvider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  client.get.mockResolvedValue({ data: INSTRUCTORS })
})

// ── rendering ──

it('renders page title', async () => {
  renderPage()
  expect(await screen.findByText('Instructor Accounts')).toBeInTheDocument()
})

it('renders Add Account button', async () => {
  renderPage()
  expect(await screen.findByRole('button', { name: /add account/i })).toBeInTheDocument()
})

it('renders instructor names after loading', async () => {
  renderPage()
  expect(await screen.findByText('Sarah Chen')).toBeInTheDocument()
  expect(await screen.findByText('Tom Nguyen')).toBeInTheDocument()
})

it('shows Active badge for logged-in instructor', async () => {
  renderPage()
  const row = await screen.findByText('Sarah Chen')
  const tr = row.closest('tr')
  expect(within(tr).getByText('Active')).toBeInTheDocument()
})

it('shows Pending badge for never-logged-in active instructor', async () => {
  renderPage()
  const row = await screen.findByText('Tom Nguyen')
  const tr = row.closest('tr')
  expect(within(tr).getByText('Pending')).toBeInTheDocument()
})

it('shows Inactive badge for deactivated instructor', async () => {
  renderPage()
  const row = await screen.findByText('Linda Wu')
  const tr = row.closest('tr')
  expect(within(tr).getByText('Inactive')).toBeInTheDocument()
})

it('activating an inactive instructor flips its own row without reshuffling other rows', async () => {
  // Two inactive instructors, with Mia *not* adjacent to the active/inactive
  // boundary. Activating her used to trigger a live re-sort that moved her
  // above Linda — so the row a user just clicked "Activate" on would still
  // show "Activate" a moment later (a different account had slid into that
  // screen position), leading to an accidental double-activation.
  const withTwoInactive = [
    ...INSTRUCTORS,
    {
      user_id: 5,
      first_name: 'Mia',
      last_name: 'Torres',
      email: 'm.torres@univ.edu',
      role: 'instructor',
      is_active: false,
      department: null,
      last_login: null,
      created_at: '2026-03-01T00:00:00',
      activated_at: '2026-03-01T00:05:00',
    },
  ]
  client.get.mockResolvedValue({ data: withTwoInactive })
  renderPage()
  await screen.findByText('Sarah Chen')

  const namesInOrder = () =>
    screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[0].querySelector('span').textContent)

  expect(namesInOrder()).toEqual(['Sarah Chen', 'Tom Nguyen', 'Linda Wu', 'Mia Torres'])

  client.patch.mockResolvedValueOnce({
    data: { ...withTwoInactive[3], is_active: true },
  })

  const miaRow = screen.getByText('Mia Torres').closest('tr')
  fireEvent.click(within(miaRow).getByRole('button', { name: 'Activate' }))

  await waitFor(() => {
    expect(within(miaRow).getByRole('button', { name: 'Deactivate' })).toBeInTheDocument()
  })

  // Row order is unchanged — Mia flipped in place instead of jumping above Linda.
  expect(namesInOrder()).toEqual(['Sarah Chen', 'Tom Nguyen', 'Linda Wu', 'Mia Torres'])
  const lindaRow = screen.getByText('Linda Wu').closest('tr')
  expect(within(lindaRow).getByText('Inactive')).toBeInTheDocument()
  expect(within(lindaRow).getByRole('button', { name: 'Activate' })).toBeInTheDocument()
})

it('shows error when API fails', async () => {
  client.get.mockRejectedValueOnce(new Error('Network error'))
  renderPage()
  expect(await screen.findByText(/could not load instructor accounts/i)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
})

it('mutation failures show Dismiss only and do not offer list Retry', async () => {
  renderPage()
  await screen.findByText('Sarah Chen')

  client.patch.mockRejectedValueOnce({
    response: { data: { detail: 'Could not update account status.' } },
  })

  fireEvent.click(screen.getAllByRole('button', { name: 'Deactivate' })[0])
  expect(await screen.findByText(/could not update account status/i)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
})

// ── filter tabs ──

it('All filter shows all instructors', async () => {
  renderPage()
  await screen.findByText('Sarah Chen')
  fireEvent.click(screen.getByRole('tab', { name: 'All' }))
  expect(screen.getByText('Sarah Chen')).toBeInTheDocument()
  expect(screen.getByText('Tom Nguyen')).toBeInTheDocument()
  expect(screen.getByText('Linda Wu')).toBeInTheDocument()
})

it('Active filter hides Inactive and Pending instructors', async () => {
  renderPage()
  await screen.findByText('Sarah Chen')
  fireEvent.click(screen.getByRole('tab', { name: 'Active' }))
  expect(screen.getByText('Sarah Chen')).toBeInTheDocument()
  expect(screen.queryByText('Tom Nguyen')).not.toBeInTheDocument()
  expect(screen.queryByText('Linda Wu')).not.toBeInTheDocument()
})

it('Inactive filter shows only inactive instructors', async () => {
  renderPage()
  await screen.findByText('Linda Wu')
  fireEvent.click(screen.getByRole('tab', { name: 'Inactive' }))
  expect(screen.getByText('Linda Wu')).toBeInTheDocument()
  expect(screen.queryByText('Sarah Chen')).not.toBeInTheDocument()
})

it('Pending filter shows only pending instructors', async () => {
  renderPage()
  await screen.findByText('Tom Nguyen')
  fireEvent.click(screen.getByRole('tab', { name: 'Pending' }))
  expect(screen.getByText('Tom Nguyen')).toBeInTheDocument()
  expect(screen.queryByText('Sarah Chen')).not.toBeInTheDocument()
})

// ── search ──

it('search by name filters table', async () => {
  renderPage()
  await screen.findByText('Sarah Chen')
  fireEvent.change(screen.getByPlaceholderText(/search instructors/i), {
    target: { value: 'sarah' },
  })
  expect(screen.getByText('Sarah Chen')).toBeInTheDocument()
  expect(screen.queryByText('Tom Nguyen')).not.toBeInTheDocument()
})

it('search by email filters table', async () => {
  renderPage()
  await screen.findByText('Sarah Chen')
  fireEvent.change(screen.getByPlaceholderText(/search instructors/i), {
    target: { value: 'l.wu' },
  })
  expect(screen.getByText('Linda Wu')).toBeInTheDocument()
  expect(screen.queryByText('Sarah Chen')).not.toBeInTheDocument()
})

// ── modal ──

describe('Add Account modal', () => {
  async function openModal() {
    renderPage()
    await screen.findByText('Sarah Chen')
    fireEvent.click(screen.getByRole('button', { name: /add account/i }))
  }

  it('opens when Add Account is clicked', async () => {
    await openModal()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Add Instructor Account')).toBeInTheDocument()
  })

  it('closes on Cancel', async () => {
    await openModal()
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows validation errors on empty submit', async () => {
    await openModal()
    fireEvent.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findAllByText('Required')).not.toHaveLength(0)
  })

  it('does not render a password field', async () => {
    await openModal()
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument()
  })

  it('shows email format error for invalid email', async () => {
    await openModal()
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Jane' } })
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Smith' } })
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'not-an-email' } })
    fireEvent.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findByText(/invalid email/i)).toBeInTheDocument()
  })

  it('submits and adds new instructor to table', async () => {
    const newInstructor = {
      user_id: 99,
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'j.smith@univ.edu',
      role: 'instructor',
      is_active: true,
      department: 'Math',
      last_login: null,
      created_at: '2026-06-11T00:00:00',
      activated_at: null,
      activation_email_sent: true,
    }
    client.post.mockResolvedValueOnce({ data: newInstructor })

    await openModal()
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Jane' } })
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Smith' } })
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'j.smith@univ.edu' } })
    fireEvent.change(screen.getByLabelText(/department/i), { target: { value: 'Math' } })
    fireEvent.click(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => expect(client.post).toHaveBeenCalledWith(
      '/admin/users',
      expect.objectContaining({ email: 'j.smith@univ.edu' }),
    ))
    expect(await screen.findByText('Jane Smith')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('warns when the activation email failed to send', async () => {
    const newInstructor = {
      user_id: 99,
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'j.smith@univ.edu',
      role: 'instructor',
      is_active: true,
      department: 'Math',
      last_login: null,
      created_at: '2026-06-11T00:00:00',
      activated_at: null,
      activation_email_sent: false,
    }
    client.post.mockResolvedValueOnce({ data: newInstructor })

    await openModal()
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Jane' } })
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Smith' } })
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'j.smith@univ.edu' } })
    fireEvent.click(screen.getByRole('button', { name: /create account/i }))

    expect(await screen.findByText(/activation email to j.smith@univ.edu failed to send/i)).toBeInTheDocument()
  })

  it('shows conflict error when email already exists', async () => {
    client.post.mockRejectedValueOnce({
      response: { status: 409, data: { detail: 'An account with this email already exists' } },
    })

    await openModal()
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Jane' } })
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Smith' } })
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 's.chen@univ.edu' } })
    fireEvent.click(screen.getByRole('button', { name: /create account/i }))

    expect(await screen.findByText(/already exists/i)).toBeInTheDocument()
  })

  it('shows server error on 500', async () => {
    client.post.mockRejectedValueOnce({
      response: { status: 500, data: { detail: 'Internal Server Error' } },
    })

    await openModal()
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Jane' } })
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Smith' } })
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'jane@univ.edu' } })
    fireEvent.click(screen.getByRole('button', { name: /create account/i }))

    expect(await screen.findByText('Internal Server Error')).toBeInTheDocument()
  })
})

// ── resend activation ──

describe('Resend Activation', () => {
  it('shows a resend button only for pending instructors', async () => {
    renderPage()
    const pendingRow = (await screen.findByText('Tom Nguyen')).closest('tr')
    const activeRow = screen.getByText('Sarah Chen').closest('tr')
    expect(within(pendingRow).getByRole('button', { name: /resend activation/i })).toBeInTheDocument()
    expect(within(activeRow).queryByRole('button', { name: /resend activation/i })).not.toBeInTheDocument()
  })

  it('resends the activation email', async () => {
    client.post.mockResolvedValueOnce({ data: { activation_email_sent: true } })

    renderPage()
    const pendingRow = (await screen.findByText('Tom Nguyen')).closest('tr')
    fireEvent.click(within(pendingRow).getByRole('button', { name: /resend activation/i }))

    await waitFor(() =>
      expect(client.post).toHaveBeenCalledWith('/admin/users/3/resend-activation')
    )
  })

  it('shows an error if resend fails', async () => {
    client.post.mockResolvedValueOnce({ data: { activation_email_sent: false } })

    renderPage()
    const pendingRow = (await screen.findByText('Tom Nguyen')).closest('tr')
    fireEvent.click(within(pendingRow).getByRole('button', { name: /resend activation/i }))

    expect(await screen.findByText(/resend failed/i)).toBeInTheDocument()
  })
})
