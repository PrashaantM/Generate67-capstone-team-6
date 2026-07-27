import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fetchBankShares,
  addBankShare,
  updateBankShare,
  removeBankShare,
} from '../api/question_bank'
import QuestionBankShareModal from '../components/questions/QuestionBankShareModal'

vi.mock('../api/question_bank', () => ({
  fetchBankShares: vi.fn(),
  addBankShare: vi.fn(),
  updateBankShare: vi.fn(),
  removeBankShare: vi.fn(),
}))

const SHARE = {
  user_id: 2,
  email: 'collab@example.com',
  first_name: 'Collab',
  last_name: 'Two',
  permission: 'view',
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchBankShares.mockResolvedValue({ data: [] })
  addBankShare.mockResolvedValue({ data: { ...SHARE } })
  updateBankShare.mockResolvedValue({ data: { ...SHARE, permission: 'edit' } })
  removeBankShare.mockResolvedValue({})
})

describe('QuestionBankShareModal', () => {
  it('does not render when closed', () => {
    render(<QuestionBankShareModal open={false} bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(screen.queryByText('Manage sharing — "Midterm Bank"')).not.toBeInTheDocument()
  })

  it('loads and displays existing shares when opened', async () => {
    fetchBankShares.mockResolvedValue({ data: [SHARE] })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(await screen.findByText('Collab Two')).toBeInTheDocument()
    expect(screen.getByText('collab@example.com')).toBeInTheDocument()
    expect(fetchBankShares).toHaveBeenCalledWith(5)
  })

  it('shows an empty state when the bank has no shares', async () => {
    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(await screen.findByText('Not shared yet')).toBeInTheDocument()
  })

  it('keeps the permission select disabled until an email is entered', async () => {
    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Not shared yet')

    expect(screen.getByLabelText('Permission')).toBeDisabled()

    fireEvent.change(screen.getByPlaceholderText('instructor2@example.com'), {
      target: { value: 'collab@example.com' },
    })

    expect(screen.getByLabelText('Permission')).toBeEnabled()
  })

  it('shares the bank by email and permission, then refreshes the list', async () => {
    fetchBankShares.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [SHARE] })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Not shared yet')

    fireEvent.change(screen.getByPlaceholderText('instructor2@example.com'), {
      target: { value: 'collab@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Permission'), { target: { value: 'view' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add access' }))

    await waitFor(() => expect(addBankShare).toHaveBeenCalledWith(5, 'collab@example.com', 'view'))
    expect(await screen.findByText('Collab Two')).toBeInTheDocument()
  })

  it('surfaces a backend error when sharing fails', async () => {
    addBankShare.mockRejectedValue({ response: { data: { detail: 'This instructor already has access to this question bank' } } })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Not shared yet')

    fireEvent.change(screen.getByPlaceholderText('instructor2@example.com'), {
      target: { value: 'collab@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add access' }))

    expect(await screen.findByText('This instructor already has access to this question bank')).toBeInTheDocument()
  })

  it('changes a share permission via the row select', async () => {
    fetchBankShares.mockResolvedValue({ data: [SHARE] })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Collab Two')

    fireEvent.change(screen.getByLabelText('Permission for collab@example.com'), {
      target: { value: 'edit' },
    })

    await waitFor(() => expect(updateBankShare).toHaveBeenCalledWith(5, 2, 'edit'))
  })

  it('removes a share', async () => {
    fetchBankShares.mockResolvedValueOnce({ data: [SHARE] }).mockResolvedValueOnce({ data: [] })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Collab Two')

    fireEvent.click(screen.getByRole('button', { name: 'Remove access' }))

    await waitFor(() => expect(removeBankShare).toHaveBeenCalledWith(5, 2))
    expect(await screen.findByText('Not shared yet')).toBeInTheDocument()
  })
})
