import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  can_manage_shares: false,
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

    expect(screen.queryByText('Share "Midterm Bank"')).not.toBeInTheDocument()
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

  it('keeps the permission dropdown disabled until an email is entered', async () => {
    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Not shared yet')

    expect(screen.getByLabelText(/^Permission$/)).toBeDisabled()

    fireEvent.change(screen.getByPlaceholderText('instructor2@example.com'), {
      target: { value: 'collab@example.com' },
    })

    expect(screen.getByLabelText(/^Permission$/)).toBeEnabled()
  })

  it('shares the bank by email and permission, then refreshes the list', async () => {
    fetchBankShares.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [SHARE] })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Not shared yet')

    fireEvent.change(screen.getByPlaceholderText('instructor2@example.com'), {
      target: { value: 'collab@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))

    await waitFor(() =>
      expect(addBankShare).toHaveBeenCalledWith(5, 'collab@example.com', 'view', false)
    )
    expect(await screen.findByText('Collab Two')).toBeInTheDocument()
  })

  it('surfaces a backend error when sharing fails', async () => {
    addBankShare.mockRejectedValue({ response: { data: { detail: 'This instructor already has access to this question bank' } } })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Not shared yet')

    fireEvent.change(screen.getByPlaceholderText('instructor2@example.com'), {
      target: { value: 'collab@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))

    expect(await screen.findByText('This instructor already has access to this question bank')).toBeInTheDocument()
  })

  it('changes a share permission via the row dropdown', async () => {
    fetchBankShares.mockResolvedValue({ data: [SHARE] })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Collab Two')

    fireEvent.click(screen.getByLabelText('Permission for collab@example.com'))
    const menu = screen.getByRole('listbox', { name: 'Permission for collab@example.com' })
    fireEvent.click(within(menu).getByText('Edit'))

    await waitFor(() => expect(updateBankShare).toHaveBeenCalledWith(5, 2, 'edit'))
  })

  it('hides the manage-sharing checkbox for a non-creator viewer', async () => {
    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Not shared yet')

    expect(screen.queryByLabelText('Allow this user to manage sharing')).not.toBeInTheDocument()
  })

  it('lets the creator grant manage-sharing access when adding a share', async () => {
    fetchBankShares.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [SHARE] })

    render(
      <QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} isCreator />
    )
    await screen.findByText('Not shared yet')

    fireEvent.change(screen.getByPlaceholderText('instructor2@example.com'), {
      target: { value: 'collab@example.com' },
    })
    fireEvent.click(screen.getByLabelText('Allow this user to manage sharing'))
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))

    await waitFor(() =>
      expect(addBankShare).toHaveBeenCalledWith(5, 'collab@example.com', 'view', true)
    )
  })

  it('lets the creator toggle an existing share\'s manage-sharing access', async () => {
    fetchBankShares.mockResolvedValue({ data: [SHARE] })

    render(
      <QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} isCreator />
    )
    const row = (await screen.findByText('Collab Two')).closest('li')

    fireEvent.click(within(row).getByLabelText(/Can also manage sharing/))

    await waitFor(() => expect(updateBankShare).toHaveBeenCalledWith(5, 2, 'view', true))
  })

  it('shows a Manager badge for a share with can_manage_shares set', async () => {
    fetchBankShares.mockResolvedValue({ data: [{ ...SHARE, can_manage_shares: true }] })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(await screen.findByText('Manager')).toBeInTheDocument()
  })

  it('disables the permission dropdown on the viewer\'s own row when they are not the creator', async () => {
    fetchBankShares.mockResolvedValue({ data: [{ ...SHARE, user_id: 3, can_manage_shares: true }] })

    render(
      <QuestionBankShareModal
        open
        bankId={5}
        bankName="Midterm Bank"
        onClose={vi.fn()}
        currentUserId={3}
      />
    )
    await screen.findByText('Collab Two')

    expect(screen.getByLabelText('Permission for collab@example.com')).toBeDisabled()
  })

  it('leaves the permission dropdown enabled on the creator\'s own row', async () => {
    fetchBankShares.mockResolvedValue({ data: [{ ...SHARE, user_id: 1 }] })

    render(
      <QuestionBankShareModal
        open
        bankId={5}
        bankName="Midterm Bank"
        onClose={vi.fn()}
        isCreator
        currentUserId={1}
      />
    )
    await screen.findByText('Collab Two')

    expect(screen.getByLabelText('Permission for collab@example.com')).toBeEnabled()
  })

  it('removes a share', async () => {
    fetchBankShares.mockResolvedValueOnce({ data: [SHARE] }).mockResolvedValueOnce({ data: [] })

    render(<QuestionBankShareModal open bankId={5} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Collab Two')

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(removeBankShare).toHaveBeenCalledWith(5, 2))
    expect(await screen.findByText('Not shared yet')).toBeInTheDocument()
  })
})
