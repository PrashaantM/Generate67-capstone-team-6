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
  addRosterStudent,
  fetchRoster,
  importRosterCsv,
  removeRosterStudent,
} from '../api/roster'

beforeEach(() => {
  vi.clearAllMocks()
  mockGet.mockResolvedValue({ data: [] })
  mockPost.mockResolvedValue({ data: { added: 1, errors: [] } })
  mockDelete.mockResolvedValue({})
})

describe('roster api client', () => {
  it('fetchRoster calls the list endpoint', async () => {
    mockGet.mockResolvedValueOnce({ data: [{ student_number: '1' }] })

    const result = await fetchRoster(9)

    expect(mockGet).toHaveBeenCalledWith('/offerings/9/roster', {
      params: undefined,
    })
    expect(result).toEqual([{ student_number: '1' }])
  })

  it('fetchRoster passes anonymize=true when requested', async () => {
    mockGet.mockResolvedValueOnce({ data: [{ student_number: 'S000001' }] })

    const result = await fetchRoster(9, { anonymize: true })

    expect(mockGet).toHaveBeenCalledWith('/offerings/9/roster', {
      params: { anonymize: true },
    })
    expect(result).toEqual([{ student_number: 'S000001' }])
  })

  it('addRosterStudent posts the create payload', async () => {
    const payload = {
      student_number: '123',
      first_name: 'A',
      last_name: 'B',
      email: 'a@example.com',
    }
    mockPost.mockResolvedValueOnce({ data: payload })

    const result = await addRosterStudent(9, payload)

    expect(mockPost).toHaveBeenCalledWith('/offerings/9/roster', payload)
    expect(result).toEqual(payload)
  })

  it('removeRosterStudent calls the delete endpoint', async () => {
    await removeRosterStudent(9, 15)

    expect(mockDelete).toHaveBeenCalledWith('/offerings/9/roster/15')
  })

  it('importRosterCsv uploads multipart file', async () => {
    const file = new File(['csv'], 'roster.csv', { type: 'text/csv' })

    await importRosterCsv(9, file)

    expect(mockPost).toHaveBeenCalledWith(
      '/offerings/9/roster/import',
      expect.any(FormData)
    )
    expect(mockPost.mock.calls[0]).toHaveLength(2)

    const formData = mockPost.mock.calls[0][1]
    expect(formData.get('file')).toBe(file)
  })
})
