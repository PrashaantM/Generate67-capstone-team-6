import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import ActivateAccountPage from '../pages/ActivateAccountPage'
import client from '../api/client'

vi.mock('../api/client', () => ({
  default: { post: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

function renderPage(initialEntry = '/activate-account') {
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ActivateAccountPage />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

it('renders the activation form', () => {
  renderPage()
  expect(screen.getByLabelText('Email')).toBeInTheDocument()
  expect(screen.getByLabelText('Activation Code')).toBeInTheDocument()
  expect(screen.getByLabelText('New Password')).toBeInTheDocument()
  expect(screen.getByLabelText('Confirm Password')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Activate Account' })).toBeInTheDocument()
})

it('prefills the email from the query string', () => {
  renderPage('/activate-account?email=instructor%40example.com')
  expect(screen.getByLabelText('Email')).toHaveValue('instructor@example.com')
})

it('validates required and malformed fields', async () => {
  renderPage()
  fireEvent.submit(screen.getByRole('button', { name: 'Activate Account' }).closest('form'))

  expect(await screen.findByText('Email is required')).toBeInTheDocument()
  expect(screen.getByText('Activation code is required')).toBeInTheDocument()
  expect(screen.getByText('New password is required')).toBeInTheDocument()
  expect(screen.getByText('Please confirm your password')).toBeInTheDocument()
  expect(screen.getByText('You must accept the Legal & Privacy Notice')).toBeInTheDocument()
})

it('validates mismatched passwords', async () => {
  renderPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@example.com' } })
  fireEvent.change(screen.getByLabelText('Activation Code'), { target: { value: '123456' } })
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'different' } })
  fireEvent.click(screen.getByLabelText('I agree to the Legal and Privacy Notice'))
  fireEvent.submit(screen.getByRole('button', { name: 'Activate Account' }).closest('form'))

  expect(await screen.findByText('Passwords do not match')).toBeInTheDocument()
})

it('submits activation and shows a success message', async () => {
  client.post.mockResolvedValueOnce({
    data: { message: 'Account activated successfully' },
  })

  renderPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@example.com' } })
  fireEvent.change(screen.getByLabelText('Activation Code'), { target: { value: '123456' } })
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.click(screen.getByLabelText('I agree to the Legal and Privacy Notice'))
  fireEvent.submit(screen.getByRole('button', { name: 'Activate Account' }).closest('form'))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/auth/account-activation/confirm', {
      email: 'instructor@example.com',
      otp_code: '123456',
      new_password: 'newSecurePass1',
      accept_legal_notice: true,
    })
  })

  expect(await screen.findByText('Account activated successfully')).toBeInTheDocument()
})

it('shows a server error for an invalid or expired code', async () => {
  client.post.mockRejectedValueOnce({
    response: { status: 400, data: { detail: 'Invalid or expired activation code' } },
  })

  renderPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@example.com' } })
  fireEvent.change(screen.getByLabelText('Activation Code'), { target: { value: '000000' } })
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'newSecurePass1' } })
  fireEvent.click(screen.getByLabelText('I agree to the Legal and Privacy Notice'))
  fireEvent.submit(screen.getByRole('button', { name: 'Activate Account' }).closest('form'))

  expect(
    await screen.findByText('Invalid or expired activation code. Contact your administrator for a new one.')
  ).toBeInTheDocument()
})
