import { beforeEach, describe, expect, it, vi } from 'vitest'
import client from '../api/client'
import {
  fetchVariantAssignments,
  upsertVariantAssignment,
  deleteVariantAssignment,
} from '../api/variantAssignments'

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('variantAssignments API', () => {
  describe('fetchVariantAssignments', () => {
    it('fetches variant assignments for an exam', async () => {
      const mockAssignments = [
        {
          assignment_id: 1,
          exam_id: 10,
          student_id: 101,
          student_number: 'S001',
          first_name: 'Alice',
          last_name: 'Smith',
          variant_id: 1,
          variant_label: 'A',
          assigned_at: '2026-07-01T10:00:00Z',
        },
        {
          assignment_id: 2,
          exam_id: 10,
          student_id: 102,
          student_number: 'S002',
          first_name: 'Bob',
          last_name: 'Johnson',
          variant_id: 2,
          variant_label: 'B',
          assigned_at: '2026-07-01T10:05:00Z',
        },
      ]

      client.get.mockResolvedValue({ data: mockAssignments })

      const result = await fetchVariantAssignments(10)

      expect(client.get).toHaveBeenCalledWith('/exams/10/variant-assignments')
      expect(result).toEqual(mockAssignments)
    })

    it('handles empty assignment list', async () => {
      client.get.mockResolvedValue({ data: [] })

      const result = await fetchVariantAssignments(10)

      expect(result).toEqual([])
    })

    it('throws error when API call fails', async () => {
      const mockError = {
        response: {
          status: 404,
          data: { detail: 'Exam not found' },
        },
      }
      client.get.mockRejectedValue(mockError)

      await expect(fetchVariantAssignments(10)).rejects.toEqual(mockError)
    })
  })

  describe('upsertVariantAssignment', () => {
    it('assigns a variant to a student', async () => {
      const mockAssignment = {
        assignment_id: 1,
        exam_id: 10,
        student_id: 101,
        student_number: 'S001',
        first_name: 'Alice',
        last_name: 'Smith',
        variant_id: 1,
        variant_label: 'A',
        assigned_at: '2026-07-01T10:00:00Z',
      }

      client.put.mockResolvedValue({ data: mockAssignment })

      const result = await upsertVariantAssignment(10, 101, { variant_id: 1 })

      expect(client.put).toHaveBeenCalledWith(
        '/exams/10/variant-assignments/101',
        { variant_id: 1 }
      )
      expect(result).toEqual(mockAssignment)
    })

    it('updates an existing assignment', async () => {
      const mockAssignment = {
        assignment_id: 1,
        exam_id: 10,
        student_id: 101,
        student_number: 'S001',
        first_name: 'Alice',
        last_name: 'Smith',
        variant_id: 2,
        variant_label: 'B',
        assigned_at: '2026-07-01T11:00:00Z',
      }

      client.put.mockResolvedValue({ data: mockAssignment })

      const result = await upsertVariantAssignment(10, 101, { variant_id: 2 })

      expect(client.put).toHaveBeenCalledWith(
        '/exams/10/variant-assignments/101',
        { variant_id: 2 }
      )
      expect(result).toEqual(mockAssignment)
    })

    it('throws error when student not on roster', async () => {
      const mockError = {
        response: {
          status: 404,
          data: { detail: 'Student not found on offering roster' },
        },
      }
      client.put.mockRejectedValue(mockError)

      await expect(
        upsertVariantAssignment(10, 999, { variant_id: 1 })
      ).rejects.toEqual(mockError)
    })

    it('throws error when variant not found for exam', async () => {
      const mockError = {
        response: {
          status: 404,
          data: { detail: 'Variant not found for this exam' },
        },
      }
      client.put.mockRejectedValue(mockError)

      await expect(
        upsertVariantAssignment(10, 101, { variant_id: 999 })
      ).rejects.toEqual(mockError)
    })

    it('throws error when user not authorized', async () => {
      const mockError = {
        response: {
          status: 403,
          data: { detail: 'Not authorized to manage this exam' },
        },
      }
      client.put.mockRejectedValue(mockError)

      await expect(
        upsertVariantAssignment(10, 101, { variant_id: 1 })
      ).rejects.toEqual(mockError)
    })
  })

  describe('deleteVariantAssignment', () => {
    it('removes a variant assignment', async () => {
      client.delete.mockResolvedValue({ status: 204 })

      await deleteVariantAssignment(10, 101)

      expect(client.delete).toHaveBeenCalledWith('/exams/10/variant-assignments/101')
    })

    it('throws error when assignment not found', async () => {
      const mockError = {
        response: {
          status: 404,
          data: { detail: 'Assignment not found' },
        },
      }
      client.delete.mockRejectedValue(mockError)

      await expect(deleteVariantAssignment(10, 999)).rejects.toEqual(mockError)
    })

    it('throws error when user not authorized', async () => {
      const mockError = {
        response: {
          status: 403,
          data: { detail: 'Not authorized to manage this exam' },
        },
      }
      client.delete.mockRejectedValue(mockError)

      await expect(deleteVariantAssignment(10, 101)).rejects.toEqual(mockError)
    })
  })
})
