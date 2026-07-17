import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockGet = vi.fn()
const mockPost = vi.fn()
const mockPatch = vi.fn()

vi.mock('../api/client', () => ({
  default: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: (...args) => mockPatch(...args),
  },
  setUnauthorizedHandler: vi.fn(),
}))

import { fetchExam } from '../api/exams'
import {
  fetchVariants,
  formatVariantStatusLabel,
  formatVariantStrategyLabel,
  generateVariants,
} from '../api/variants'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('exams api client', () => {
  it('fetchExam calls the exam detail endpoint', async () => {
    mockGet.mockResolvedValueOnce({ data: { exam_id: 5, status: 'finalized' } })
    const result = await fetchExam(5)
    expect(mockGet).toHaveBeenCalledWith('/exams/5')
    expect(result.exam_id).toBe(5)
  })
})

describe('variants api client', () => {
  it('fetchVariants calls the list endpoint', async () => {
    mockGet.mockResolvedValueOnce({ data: [{ variant_id: 1 }] })
    const result = await fetchVariants(7)
    expect(mockGet).toHaveBeenCalledWith('/exams/7/variants', { params: {} })
    expect(result).toEqual([{ variant_id: 1 }])
  })

  it('generateVariants posts count and strategy', async () => {
    const payload = { count: 3, strategy: 'both' }
    mockPost.mockResolvedValueOnce({ data: { variants: [] } })
    await generateVariants(7, payload)
    expect(mockPost).toHaveBeenCalledWith('/exams/7/generate-variants', payload)
  })

  it('formats strategy and status labels for generation metadata', () => {
    expect(formatVariantStrategyLabel('both')).toBe('Questions and answers')
    expect(formatVariantStrategyLabel('questions')).toBe('Questions only')
    expect(formatVariantStrategyLabel('answers')).toBe('Answers only')
    expect(formatVariantStrategyLabel(null)).toBe('—')
    expect(formatVariantStatusLabel('generated')).toBe('Generated')
    expect(formatVariantStatusLabel('exported')).toBe('Exported')
    expect(formatVariantStatusLabel(null)).toBe('—')
  })
})
