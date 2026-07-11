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
import { fetchVariants, generateVariants, regenerateVariants } from '../api/variants'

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

  it('regenerateVariants patches count and strategy', async () => {
    const payload = { count: 2, strategy: 'questions' }
    mockPatch.mockResolvedValueOnce({ data: { variants: [] } })
    await regenerateVariants(7, payload)
    expect(mockPatch).toHaveBeenCalledWith('/exams/7/variants', payload)
  })
})
