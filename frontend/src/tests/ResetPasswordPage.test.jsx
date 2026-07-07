import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ResetPasswordPage from '../pages/ResetPasswordPage'
import client from '../api/client'

const mockNavigate = vi.hoisted(() => vi.fn())

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('../api/client', () => ({
  default: { post: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

function renderPage(token = 'valid-reset-token-value') {
  render(
    <MemoryRouter initialEntries={[`/reset-password?token=${token}`]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

it('renders reset password form when token is present', () => {
  renderPage()
  expect(screen.getByLabelText('New Password')).toBeInTheDocument()
  expect(screen.getByLabelText('Confirm Password')).toBeInTheDocument()
})

it('shows error when token is missing', () => {
  renderPage('')
  expect(screen.getByText(/reset link is invalid/i)).toBeInTheDocument()
})

it('validates password confirmation', async () => {
  renderPage()
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newpassword123' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'different123' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Update Password' }).closest('form'))
  expect(await screen.findByText('Passwords do not match')).toBeInTheDocument()
})

it('submits password reset successfully', async () => {
  client.post.mockResolvedValueOnce({ data: { message: 'Password updated successfully' } })
  renderPage()

  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newpassword123' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'newpassword123' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Update Password' }).closest('form'))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/auth/password-reset/confirm', {
      token: 'valid-reset-token-value',
      new_password: 'newpassword123',
    })
  })

  expect(await screen.findByRole('status')).toHaveTextContent('Password updated successfully')
})

it('shows invalid token error from server', async () => {
  client.post.mockRejectedValueOnce({
    response: { status: 400, data: { detail: 'Invalid or expired reset token' } },
  })
  renderPage()

  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newpassword123' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'newpassword123' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Update Password' }).closest('form'))

  expect(await screen.findByText('Invalid or expired reset token')).toBeInTheDocument()
})
