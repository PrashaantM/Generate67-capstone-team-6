import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchBankHistory } from '../api/question_bank'
import QuestionBankHistoryModal from '../components/questions/QuestionBankHistoryModal'

vi.mock('../api/question_bank', () => ({
  fetchBankHistory: vi.fn(),
}))

const RENAME_ENTRY = {
  history_id: 'bank-3',
  bank_id: 5,
  entity_type: 'bank',
  entity_id: null,
  entity_label_snapshot: null,
  action: 'bank.update',
  field_name: 'bank_name',
  old_value: 'Midterm Bank',
  new_value: 'Midterm Practice Set',
  changed_by_user_id: 1,
  changed_by_email_snapshot: 'kohei.sawabe@example.com',
  changed_at: '2026-08-03T09:02:00Z',
}

const SHARE_ENTRY = {
  history_id: 'share-2',
  bank_id: 5,
  entity_type: 'share',
  entity_id: 2,
  entity_label_snapshot: 'collab@example.com',
  action: 'share.add',
  field_name: 'permission',
  old_value: null,
  new_value: 'view',
  changed_by_user_id: 1,
  changed_by_email_snapshot: 'kohei.sawabe@example.com',
  changed_at: '2026-08-02T16:51:00Z',
}

const TAG_ENTRY = {
  history_id: 'tag-7',
  bank_id: 5,
  entity_type: 'tag',
  entity_id: 12,
  entity_label_snapshot: 'What is 2 + 2?',
  action: 'question.tag.add',
  field_name: 'tag',
  old_value: null,
  new_value: 'arithmetic',
  changed_by_user_id: 1,
  changed_by_email_snapshot: 'kohei.sawabe@example.com',
  changed_at: '2026-08-02T16:40:00Z',
}

const ANSWER_OPTIONS_ENTRY = {
  history_id: 'bank-11',
  bank_id: 5,
  entity_type: 'question',
  entity_id: 21,
  entity_label_snapshot: 'What is 2 + 2?',
  action: 'question.update',
  field_name: 'answer_options',
  old_value: '3; ✓4',
  new_value: '✓3; 5',
  changed_by_user_id: 1,
  changed_by_email_snapshot: 'kohei.sawabe@example.com',
  changed_at: '2026-08-03T11:00:00Z',
}

const NAMED_ENTRY = {
  history_id: 'bank-9',
  bank_id: 5,
  entity_type: 'bank',
  entity_id: null,
  entity_label_snapshot: null,
  action: 'bank.archive',
  field_name: 'status',
  old_value: 'active',
  new_value: 'archived',
  changed_by_user_id: 1,
  changed_by_email_snapshot: 'kohei.sawabe@example.com',
  changed_by_first_name: 'Kohei',
  changed_by_last_name: 'Sawabe',
  changed_at: '2026-08-03T10:00:00Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchBankHistory.mockResolvedValue({ data: [] })
})

describe('QuestionBankHistoryModal', () => {
  it('renders an answer-options-only edit (regression: used to be silently dropped)', async () => {
    fetchBankHistory.mockResolvedValue({ data: [ANSWER_OPTIONS_ENTRY] })

    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(await screen.findByText('answer options', { exact: false })).toBeInTheDocument()
    expect(screen.getByText((_, el) => el.tagName === 'DEL' && el.textContent === '3; ✓4')).toBeInTheDocument()
    expect(screen.getByText('✓3; 5')).toBeInTheDocument()
  })

  it('hides the Sharing filter chip when the viewer cannot manage shares', async () => {
    fetchBankHistory.mockResolvedValue({ data: [RENAME_ENTRY] })

    render(
      <QuestionBankHistoryModal
        open
        bankId={5}
        courseId={9}
        bankName="Midterm Bank"
        canSeeShares={false}
        onClose={vi.fn()}
      />
    )
    await screen.findByText('Midterm Practice Set')

    expect(screen.getByRole('button', { name: 'Bank' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sharing' })).not.toBeInTheDocument()
  })

  it('shows the Sharing filter chip by default (backend already withholds share rows for non-managers)', async () => {
    fetchBankHistory.mockResolvedValue({ data: [RENAME_ENTRY] })

    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Midterm Practice Set')

    expect(screen.getByRole('button', { name: 'Sharing' })).toBeInTheDocument()
  })

  it('does not render when closed', () => {
    render(<QuestionBankHistoryModal open={false} bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(screen.queryByText('History')).not.toBeInTheDocument()
  })

  it('loads history on open and renders a plain-language entry', async () => {
    fetchBankHistory.mockResolvedValue({ data: [RENAME_ENTRY] })

    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(await screen.findByText('kohei.sawabe@example.com', { exact: false })).toBeInTheDocument()
    expect(screen.getByText((_, el) => el.tagName === 'DEL' && el.textContent === 'Midterm Bank')).toBeInTheDocument()
    expect(screen.getByText('Midterm Practice Set')).toBeInTheDocument()
    expect(fetchBankHistory).toHaveBeenCalledWith(5, 9, { limit: 20, offset: 0 })
  })

  it('prefers the actor name over email when a name is available', async () => {
    fetchBankHistory.mockResolvedValue({ data: [NAMED_ENTRY] })

    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(await screen.findByText('Kohei Sawabe', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('KS')).toBeInTheDocument()
    expect(screen.queryByText('kohei.sawabe@example.com', { exact: false })).not.toBeInTheDocument()
  })

  it('shows an empty state when there is no history yet', async () => {
    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(await screen.findByText('No activity yet')).toBeInTheDocument()
  })

  it('surfaces a backend error', async () => {
    fetchBankHistory.mockRejectedValue({ response: { data: { detail: 'Question bank not found' } } })

    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)

    expect(await screen.findByText('Question bank not found')).toBeInTheDocument()
  })

  it('filters entries by entity type', async () => {
    fetchBankHistory.mockResolvedValue({ data: [RENAME_ENTRY, SHARE_ENTRY] })

    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Midterm Practice Set')
    expect(screen.getByText('collab@example.com', { exact: false })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Bank' }))

    expect(screen.queryByText('collab@example.com', { exact: false })).not.toBeInTheDocument()
    expect(screen.getByText('Midterm Practice Set')).toBeInTheDocument()
  })

  it('groups tag/label entries under the Questions filter and renders a plain-language tag sentence', async () => {
    fetchBankHistory.mockResolvedValue({ data: [SHARE_ENTRY, TAG_ENTRY] })

    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('arithmetic', { exact: false })
    expect(screen.getByText('What is 2 + 2?', { exact: false })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Questions' }))

    expect(screen.getByText('arithmetic', { exact: false })).toBeInTheDocument()
    expect(screen.queryByText('collab@example.com', { exact: false })).not.toBeInTheDocument()
  })

  it('shows "Load earlier activity" only when a full page came back, and loads the next page on click', async () => {
    const firstPage = Array.from({ length: 20 }, (_, i) => ({
      ...RENAME_ENTRY,
      history_id: `bank-${100 - i}`,
      new_value: `Edit ${i}`,
    }))
    const secondPage = [{ ...RENAME_ENTRY, history_id: 'bank-1', new_value: 'Oldest edit' }]
    fetchBankHistory.mockResolvedValueOnce({ data: firstPage })

    render(<QuestionBankHistoryModal open bankId={5} courseId={9} bankName="Midterm Bank" onClose={vi.fn()} />)
    await screen.findByText('Edit 0')

    const loadMore = screen.getByRole('button', { name: 'Load earlier activity' })
    fetchBankHistory.mockResolvedValueOnce({ data: secondPage })
    fireEvent.click(loadMore)

    await waitFor(() =>
      expect(fetchBankHistory).toHaveBeenCalledWith(5, 9, { limit: 20, offset: 20 })
    )
    expect(await screen.findByText('Oldest edit')).toBeInTheDocument()
    // Second page was shorter than the page size, so there's nothing more to load.
    expect(screen.queryByRole('button', { name: 'Load earlier activity' })).not.toBeInTheDocument()
  })
})
