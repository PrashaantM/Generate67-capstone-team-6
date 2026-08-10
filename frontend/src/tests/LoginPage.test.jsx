import React from "react"
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, beforeEach, vi } from 'vitest'

// vi.hoisted ensures mockNavigate exists before vi.mock factories run
const mockNavigate = vi.hoisted(() => vi.fn())

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('../api/client', () => ({
  default: { post: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

import { MemoryRouter } from 'react-router-dom'
import LoginPage from '../pages/LoginPage'
import { AuthProvider } from '../context/AuthContext'
import client from '../api/client'

function renderLoginPage() {
  render(
    <MemoryRouter>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  vi.clearAllMocks()
})

// --- field rendering ---

it('email field renders', () => {
  renderLoginPage()
  expect(screen.getByLabelText('Email')).toBeInTheDocument()
})

it('password field renders', () => {
  renderLoginPage()
  expect(screen.getByLabelText('Password')).toBeInTheDocument()
})

it('submit button renders', () => {
  renderLoginPage()
  expect(screen.getByRole('button', { name: 'Log In' })).toBeInTheDocument()
})

// --- validation ---

it('validation prevents empty email submission', async () => {
  renderLoginPage()
  fireEvent.submit(screen.getByRole('button', { name: 'Log In' }).closest('form'))
  expect(await screen.findByText('Email is required')).toBeInTheDocument()
})

it('validation prevents empty password submission', async () => {
  renderLoginPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@test.com' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Log In' }).closest('form'))
  expect(await screen.findByText('Password is required')).toBeInTheDocument()
})

// --- submission ---

it('login succeeds with valid credentials', async () => {
  client.post.mockResolvedValueOnce({
    data: {
      access_token: 'jwt',
      role: 'admin',
      user: { legal_notice_accepted: true, legal_notice_version: '1.0' },
    },
  })
  renderLoginPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@test.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Log In' }).closest('form'))
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/dashboard'))
})

it('login sends users who have not accepted the legal notice to the gate', async () => {
  client.post.mockResolvedValueOnce({
    data: {
      access_token: 'jwt',
      role: 'instructor',
      user: { legal_notice_accepted: false },
    },
  })
  renderLoginPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'instructor@test.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Log In' }).closest('form'))
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/accept-legal-notice'))
})

it('login fails with invalid credentials', async () => {
  client.post.mockRejectedValueOnce({ response: { status: 401 } })
  renderLoginPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'bad@test.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Log In' }).closest('form'))
  expect(await screen.findByText('Invalid email or password')).toBeInTheDocument()
})

it('validation error shows form validation message', async () => {
  client.post.mockRejectedValueOnce({ response: { status: 422 } })
  renderLoginPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'notvalid' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Log In' }).closest('form'))
  expect(await screen.findByText('Please enter a valid email address and password.')).toBeInTheDocument()
})

it('server errors display error message', async () => {
  client.post.mockRejectedValueOnce({ response: { status: 500 } })
  renderLoginPage()
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@test.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Log In' }).closest('form'))
  expect(await screen.findByText('Server error. Please try again.')).toBeInTheDocument()
})

// --- remember me ---

it('remember me checkbox renders unchecked by default', () => {
  renderLoginPage()
  expect(screen.getByRole('checkbox', { name: 'Remember me' })).not.toBeChecked()
})

it('remember me can be toggled', () => {
  renderLoginPage()
  const checkbox = screen.getByRole('checkbox', { name: 'Remember me' })
  fireEvent.click(checkbox)
  expect(checkbox).toBeChecked()
})

it('login passes rememberMe through to persist the session', async () => {
  client.post.mockResolvedValueOnce({
    data: {
      access_token: 'jwt',
      role: 'instructor',
      user: { legal_notice_accepted: true, legal_notice_version: '1.0' },
    },
  })
  renderLoginPage()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Remember me' }))
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@test.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Log In' }).closest('form'))
  await waitFor(() => expect(localStorage.getItem('token')).toBe('jwt'))
  expect(sessionStorage.getItem('token')).toBeNull()
})

// --- password visibility toggle ---

it('password is masked by default', () => {
  renderLoginPage()
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
})

it('clicking the show password toggle reveals the password', () => {
  renderLoginPage()
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
})

it('clicking the toggle again re-masks the password', () => {
  renderLoginPage()
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
})
