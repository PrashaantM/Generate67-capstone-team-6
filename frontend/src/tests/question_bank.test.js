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
  fetchBankHistory,
} from '../api/question_bank'

beforeEach(() => {
  vi.clearAllMocks()
  mockGet.mockResolvedValue({ data: [] })
  mockPost.mockResolvedValue({ data: {} })
  mockDelete.mockResolvedValue({})
})

describe('question_bank api client', () => {
  it('fetchBankHistory calls the history endpoint with course_id, limit, and offset', async () => {
    await fetchBankHistory(5, 9, { limit: 20, offset: 40 })

    expect(mockGet).toHaveBeenCalledWith('/banks/5/history', {
      params: { course_id: 9, limit: 20, offset: 40 },
    })
  })
})
