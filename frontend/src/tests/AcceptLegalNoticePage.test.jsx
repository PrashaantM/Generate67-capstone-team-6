import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import AcceptLegalNoticePage from '../pages/AcceptLegalNoticePage'
import client from '../api/client'

const mockNavigate = vi.hoisted(() => vi.fn())
const mockUpdateUser = vi.hoisted(() => vi.fn())
const mockLogout = vi.hoisted(() => vi.fn())

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('../api/client', () => ({
  default: { post: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => {
    const detail = error?.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return detail.map((item) => item?.msg).filter(Boolean).join('\n')
    return fallback
  }),
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    token: 'jwt',
    role: 'instructor',
    user: { legal_notice_accepted: false },
    updateUser: mockUpdateUser,
    logout: mockLogout,
  }),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

function renderPage() {
  render(
    <MemoryRouter>
      <AcceptLegalNoticePage />
    </MemoryRouter>,
  )
}

it('requires agreement before continuing', async () => {
  renderPage()
  fireEvent.submit(screen.getByRole('button', { name: 'Continue' }).closest('form'))
  expect(await screen.findByText('You must agree to continue.')).toBeInTheDocument()
  expect(client.post).not.toHaveBeenCalled()
})

it('accepts once and updates stored user so the gate does not return', async () => {
  client.post.mockResolvedValueOnce({
    data: {
      message: 'Legal & Privacy Notice accepted',
      legal_notice_accepted: true,
      legal_notice_version: '1.0',
    },
  })

  renderPage()
  fireEvent.click(screen.getByLabelText('I agree to the Legal and Privacy Notice'))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/auth/legal-notice/accept', { version: '1.0' })
  })
  expect(mockUpdateUser).toHaveBeenCalledWith({
    legal_notice_accepted: true,
    legal_notice_version: '1.0',
  })
  expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true })
})

it('shows an API error when accept fails', async () => {
  client.post.mockRejectedValueOnce({
    response: { data: { detail: 'Unsupported legal notice version' } },
  })

  renderPage()
  fireEvent.click(screen.getByLabelText('I agree to the Legal and Privacy Notice'))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

  expect(await screen.findByText('Unsupported legal notice version')).toBeInTheDocument()
  expect(mockNavigate).not.toHaveBeenCalled()
})

it('renders a 422 validation detail instead of crashing on the array', async () => {
  client.post.mockRejectedValueOnce({
    response: { data: { detail: [{ msg: 'version: field required' }] } },
  })

  renderPage()
  fireEvent.click(screen.getByLabelText('I agree to the Legal and Privacy Notice'))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

  expect(await screen.findByText('version: field required')).toBeInTheDocument()
  expect(mockNavigate).not.toHaveBeenCalled()
})

it('lets the user sign out from the gate', () => {
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(mockLogout).toHaveBeenCalled()
  expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true })
})
