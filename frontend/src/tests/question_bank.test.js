import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockGet = vi.fn()
const mockPost = vi.fn()
const mockDelete = vi.fn()

vi.mock('../api/client', () => ({
  default: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    delete: (...args) => mockDelete(...args),
  },
  setUnauthorizedHandler: vi.fn(),
}))

import {
  fetchOfferingBanks,
  assignBankToOffering,
  removeBankFromOffering,
  fetchSharedBanks,
  duplicateQuestionBank,
} from '../api/question_bank'

beforeEach(() => {
  vi.clearAllMocks()
  mockGet.mockResolvedValue({ data: [] })
  mockPost.mockResolvedValue({ data: {} })
  mockDelete.mockResolvedValue({})
})

describe('question_bank api client', () => {
  it('fetchOfferingBanks calls the list endpoint and unwraps data', async () => {
    const banks = [{ bank_id: 1, bank_name: 'Midterm Bank' }]
    mockGet.mockResolvedValueOnce({ data: banks })

    const result = await fetchOfferingBanks(9)

    expect(mockGet).toHaveBeenCalledWith('/offerings/9/banks', { params: {} })
    expect(result).toEqual(banks)
  })

  it('fetchOfferingBanks forwards filters as query params', async () => {
    await fetchOfferingBanks(9, { status: 'active' })

    expect(mockGet).toHaveBeenCalledWith('/offerings/9/banks', {
      params: { status: 'active' },
    })
  })

  it('assignBankToOffering posts the bank_id payload and unwraps data', async () => {
    const assigned = { bank_id: 5, offering_id: 9 }
    mockPost.mockResolvedValueOnce({ data: assigned })

    const result = await assignBankToOffering(9, 5)

    expect(mockPost).toHaveBeenCalledWith('/offerings/9/banks', { bank_id: 5 })
    expect(result).toEqual(assigned)
  })

  it('removeBankFromOffering calls the delete endpoint', async () => {
    await removeBankFromOffering(9, 5)

    expect(mockDelete).toHaveBeenCalledWith('/offerings/9/banks/5')
  })

  it('fetchSharedBanks calls the shared banks endpoint', async () => {
    const banks = [{ bank_id: 3, bank_name: 'Shared Bank' }]
    mockGet.mockResolvedValueOnce({ data: banks })

    const result = await fetchSharedBanks()

    expect(mockGet).toHaveBeenCalledWith('/banks/shared')
    expect(result).toEqual({ data: banks })
  })

  it('duplicateQuestionBank posts the new name and target course', async () => {
    const created = { bank_id: 42, bank_name: 'Copy' }
    mockPost.mockResolvedValueOnce({ data: created })

    const result = await duplicateQuestionBank(7, { new_name: 'Copy', target_course_id: 3 })

    expect(mockPost).toHaveBeenCalledWith('/banks/7/duplicate', {
      new_name: 'Copy',
      target_course_id: 3,
    })
    expect(result).toEqual({ data: created })
  })
})
