import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import ForgotPasswordPage from '../pages/ForgotPasswordPage'
import client from '../api/client'

vi.mock('../api/client', () => ({
  default: { post: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

function renderPage(initialEntry = '/forgot-password') {
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ForgotPasswordPage />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

it('renders the email step first', () => {
  renderPage()
  expect(screen.getByLabelText('Email')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Send Verification Code' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Verification Code')).not.toBeInTheDocument()
})

it('prefills email from the convenience link query param', () => {
  renderPage('/forgot-password?email=instructor%40example.com')
  expect(screen.getByLabelText('Email')).toHaveValue('instructor@example.com')
  expect(screen.getByRole('button', { name: 'Send Verification Code' })).toBeInTheDocument()
})

it('opens the reset step from the emailed link without putting OTP in the URL', () => {
  renderPage('/forgot-password?email=instructor%40example.com&step=reset')
  expect(screen.getByLabelText('Verification Code')).toBeInTheDocument()
  expect(screen.getByLabelText('New Password')).toBeInTheDocument()
  expect(screen.getByLabelText('Confirm Password')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Send Verification Code' })).not.toBeInTheDocument()
  expect(screen.queryByText(/Development code/i)).not.toBeInTheDocument()
})

it('ignores step=reset when email is missing so users still request a code first', () => {
  renderPage('/forgot-password?step=reset')
  expect(screen.getByRole('button', { name: 'Send Verification Code' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Verification Code')).not.toBeInTheDocument()
})

it('validates missing email', async () => {
  renderPage()
  fireEvent.submit(screen.getByRole('button', { name: 'Send Verification Code' }).closest('form'))
  expect(await screen.findByText('Email is required')).toBeInTheDocument()
})

it('requests a code and reveals the verification step without showing an OTP', async () => {
  client.post.mockResolvedValueOnce({
    data: {
      message: 'If an active account exists for that email, password reset instructions have been sent.',
    },
  })

  renderPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@example.com' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Send Verification Code' }).closest('form'))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/auth/password-reset/request', {
      email: 'instructor@example.com',
    })
  })

  expect(await screen.findByRole('status')).toHaveTextContent('password reset instructions')
  expect(screen.queryByText(/Development code/i)).not.toBeInTheDocument()
  expect(screen.getByLabelText('Verification Code')).toBeInTheDocument()
  expect(screen.getByLabelText('New Password')).toBeInTheDocument()
  expect(screen.getByLabelText('Confirm Password')).toBeInTheDocument()
})

it('shows server error on request failure', async () => {
  client.post.mockRejectedValueOnce({ response: { status: 500 } })
  renderPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@example.com' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Send Verification Code' }).closest('form'))
  expect(await screen.findByText('Server error. Please try again.')).toBeInTheDocument()
})

async function goToVerificationStep() {
  client.post.mockResolvedValueOnce({
    data: { message: 'Code sent.' },
  })
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@example.com' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Send Verification Code' }).closest('form'))
  await screen.findByLabelText('Verification Code')
}

it('validates the verification step fields', async () => {
  renderPage()
  await goToVerificationStep()

  fireEvent.submit(screen.getByRole('button', { name: 'Update Password' }).closest('form'))

  expect(await screen.findByText('Verification code is required')).toBeInTheDocument()
  expect(screen.getByText('New password is required')).toBeInTheDocument()
  expect(screen.getByText('Please confirm your password')).toBeInTheDocument()
})

it('submits the code and new password, then shows a success message', async () => {
  renderPage()
  await goToVerificationStep()

  client.post.mockResolvedValueOnce({
    data: { message: 'Password updated successfully' },
  })

  fireEvent.change(screen.getByLabelText('Verification Code'), { target: { value: '123456' } })
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Update Password' }).closest('form'))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/auth/password-reset/confirm', {
      email: 'instructor@example.com',
      otp_code: '123456',
      new_password: 'newSecurePass1',
    })
  })

  expect(await screen.findByText('Password updated successfully')).toBeInTheDocument()
})

it('shows a server error for an invalid code', async () => {
  renderPage()
  await goToVerificationStep()

  client.post.mockRejectedValueOnce({
    response: { status: 400, data: { detail: 'Invalid or expired verification code' } },
  })

  fireEvent.change(screen.getByLabelText('Verification Code'), { target: { value: '000000' } })
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Update Password' }).closest('form'))

  expect(await screen.findByText('Invalid or expired verification code')).toBeInTheDocument()
})

it('resends a code when requested', async () => {
  renderPage()
  await goToVerificationStep()

  client.post.mockResolvedValueOnce({
    data: { message: 'Code resent.' },
  })

  fireEvent.click(screen.getByText('Resend code'))

  await waitFor(() => {
    expect(client.post).toHaveBeenLastCalledWith('/auth/password-reset/request', {
      email: 'instructor@example.com',
    })
  })
  expect(await screen.findByText('Code resent.')).toBeInTheDocument()
  expect(screen.queryByText(/Development code/i)).not.toBeInTheDocument()
})
