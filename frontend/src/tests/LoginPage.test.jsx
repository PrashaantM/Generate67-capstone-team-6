import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, beforeEach, it, expect } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

import { AuthProvider } from '../context/AuthContext'
import LoginPage from '../pages/LoginPage'
import client from '../api/client'

vi.mock('../api/client')

function renderLoginPage () {
  render(
    <MemoryRouter>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear?.() // polyfilled; use ?. for Node-env safety
  vi.clearAllMocks()
})



it('email field renders', () => {
  renderLoginPage()
  expect(screen.getAllByLabelText('Email')[0]).toBeInTheDocument()
})

it('password field renders', () => {
  renderLoginPage()
  expect(screen.getAllByLabelText('Password')[0]).toBeInTheDocument()
})

it('submit button renders', () => {
  renderLoginPage()
  expect(screen.getAllByRole('button', { name: 'Sign In' })[0]).toBeInTheDocument()
})



it('validation prevents empty email submission', async () => {
  renderLoginPage()
  fireEvent.submit(screen.getAllByRole('button', { name: 'Sign In' })[0].closest('form'))
  expect(await screen.findByText(/email is required/i)).toBeInTheDocument()
})


it('validation prevents empty password submission', async () => {
  renderLoginPage()
  fireEvent.change(screen.getAllByLabelText('Email')[0], { target: { value: 'a@b.c' } })
  fireEvent.submit(screen.getAllByRole('button', { name: 'Sign In' })[0].closest('form'))
  expect(await screen.findByText(/password is required/i)).toBeInTheDocument()
})



it('login succeeds with valid credentials', async () => {
  client.post.mockResolvedValueOnce({ data: { token: 'jwt', role: 'instructor' } })
  renderLoginPage()
  fireEvent.change(screen.getAllByLabelText('Email')[0], { target: { value: 'a@b.c' } })
  fireEvent.change(screen.getAllByLabelText('Password')[0], { target: { value: 'secret' } })
  fireEvent.submit(screen.getAllByRole('button', { name: 'Sign In' })[0].closest('form'))
  await waitFor(() => expect(client.post).toHaveBeenCalled())
  expect(localStorage.getItem('token')).toBe('jwt')
})

it('login fails with invalid credentials', async () => {
  client.post.mockRejectedValueOnce({ response: { status: 401 } })
  renderLoginPage()
  fireEvent.change(screen.getAllByLabelText('Email')[0], { target: { value: 'a@b.c' } })
  fireEvent.change(screen.getAllByLabelText('Password')[0], { target: { value: 'wrong' } })
  fireEvent.submit(screen.getAllByRole('button', { name: 'Sign In' })[0].closest('form'))
  expect(await screen.findByText(/invalid/i)).toBeInTheDocument()
})

it('validation error shows form validation message', async () => {
  client.post.mockRejectedValueOnce({ response: { status: 422, data: { detail: 'Bad email' } } })
  renderLoginPage()
  fireEvent.change(screen.getAllByLabelText('Email')[0], { target: { value: 'bad' } })
  fireEvent.change(screen.getAllByLabelText('Password')[0], { target: { value: 'secret' } })
  fireEvent.submit(screen.getAllByRole('button', { name: 'Sign In' })[0].closest('form'))
  expect(await screen.findByText(/bad email/i)).toBeInTheDocument()
})

it('server errors display error message', async () => {
  client.post.mockRejectedValueOnce({ response: { status: 500 } })
  renderLoginPage()
  fireEvent.change(screen.getAllByLabelText('Email')[0], { target: { value: 'a@b.c' } })
  fireEvent.change(screen.getAllByLabelText('Password')[0], { target: { value: 'secret' } })
  fireEvent.submit(screen.getAllByRole('button', { name: 'Sign In' })[0].closest('form'))
  expect(await screen.findByText(/something went wrong/i)).toBeInTheDocument()
})
