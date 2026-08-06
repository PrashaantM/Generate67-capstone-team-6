import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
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

function LocationDisplay() {
  const location = useLocation()
  return <div data-testid="location-search">{location.search}</div>
}

// Simulates following a second emailed link (e.g. from a different account)
// via client-side routing, i.e. without the full page reload a typed/pasted
// URL would normally trigger — the worst case for stale in-memory state.
function NavigateButton({ to }) {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(to)}>
      go to second link
    </button>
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

it('removes email and step from the URL once consumed, so they do not linger in history', async () => {
  render(
    <MemoryRouter initialEntries={['/forgot-password?email=instructor%40example.com&step=reset']}>
      <LocationDisplay />
      <ForgotPasswordPage />
    </MemoryRouter>
  )

  expect(screen.getByLabelText('Verification Code')).toBeInTheDocument()
  await waitFor(() => {
    expect(screen.getByTestId('location-search')).toHaveTextContent('')
  })
})

it('uses only the first occurrence of a duplicated email/step param, per URLSearchParams.get() semantics', async () => {
  renderPage(
    '/forgot-password?email=first%40example.com&email=second%40example.com&step=reset&step=other'
  )

  // The first "step" wins ("reset"), so the confirm form renders directly.
  expect(screen.getByLabelText('Verification Code')).toBeInTheDocument()

  client.post.mockResolvedValueOnce({ data: { message: 'Password updated successfully' } })
  fireEvent.change(screen.getByLabelText('Verification Code'), { target: { value: '123456' } })
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Update Password' }).closest('form'))

  // The first "email" wins ("first@example.com"), not the second.
  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/auth/password-reset/confirm', {
      email: 'first@example.com',
      otp_code: '123456',
      new_password: 'newSecurePass1',
    })
  })
})

it('clears stale OTP/password and re-syncs to the new email when the URL changes without remounting', async () => {
  render(
    <MemoryRouter initialEntries={['/forgot-password?email=first%40example.com&step=reset']}>
      <NavigateButton to="/forgot-password?email=second%40example.com&step=reset" />
      <ForgotPasswordPage />
    </MemoryRouter>
  )

  fireEvent.change(screen.getByLabelText('Verification Code'), { target: { value: '111111' } })
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'firstAccountPass1' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'firstAccountPass1' } })

  fireEvent.click(screen.getByText('go to second link'))

  // Landing on a different account's link must not carry over the first
  // account's typed-in OTP or password into the newly rendered form.
  await waitFor(() => {
    expect(screen.getByLabelText('Verification Code')).toHaveValue('')
  })
  expect(screen.getByLabelText('New Password')).toHaveValue('')
  expect(screen.getByLabelText('Confirm Password')).toHaveValue('')

  client.post.mockResolvedValueOnce({ data: { message: 'Password updated successfully' } })
  fireEvent.change(screen.getByLabelText('Verification Code'), { target: { value: '222222' } })
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'secondAccountPass1' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'secondAccountPass1' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Update Password' }).closest('form'))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/auth/password-reset/confirm', {
      email: 'second@example.com',
      otp_code: '222222',
      new_password: 'secondAccountPass1',
    })
  })
})
