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

function renderPage() {
  render(
    <MemoryRouter>
      <ForgotPasswordPage />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

it('renders forgot password form', () => {
  renderPage()
  expect(screen.getByLabelText('Email')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Send Reset Link' })).toBeInTheDocument()
})

it('validates missing email', async () => {
  renderPage()
  fireEvent.submit(screen.getByRole('button', { name: 'Send Reset Link' }).closest('form'))
  expect(await screen.findByText('Email is required')).toBeInTheDocument()
})

it('submits reset request successfully', async () => {
  client.post.mockResolvedValueOnce({
    data: {
      message: 'If an active instructor account exists for that email, password reset instructions have been sent.',
      reset_url: 'http://localhost:5173/reset-password?token=abc123',
    },
  })

  renderPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@example.com' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Send Reset Link' }).closest('form'))

  await waitFor(() => {
    expect(client.post).toHaveBeenCalledWith('/auth/password-reset/request', {
      email: 'instructor@example.com',
    })
  })

  expect(await screen.findByRole('status')).toHaveTextContent('password reset instructions')
  expect(screen.getByRole('link', { name: /reset-password/i })).toHaveAttribute(
    'href',
    '/reset-password?token=abc123'
  )
})

it('shows server error on failure', async () => {
  client.post.mockRejectedValueOnce({ response: { status: 500 } })
  renderPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@example.com' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Send Reset Link' }).closest('form'))
  expect(await screen.findByText('Server error. Please try again.')).toBeInTheDocument()
})
