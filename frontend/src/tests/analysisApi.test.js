import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '../api/client'
import {
  getCoursePerformance,
  getExamSimilarity,
  getExamSummary,
} from '../api/analysis'

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn(),
  },
}))

describe('analysis api', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fetches exam similarity data', async () => {
    const responseData = {
      exam_id: 10,
      questions: [],
    }

    api.get.mockResolvedValueOnce({
      data: responseData,
    })

    const result = await getExamSimilarity(10)

    expect(api.get).toHaveBeenCalledWith(
      '/analysis/exams/10/similarity'
    )
    expect(result).toEqual(responseData)
  })

  it('fetches an exam summary without a variant filter', async () => {
    const responseData = {
      exam_id: 10,
      student_count: 20,
    }

    api.get.mockResolvedValueOnce({
      data: responseData,
    })

    const result = await getExamSummary(10)

    expect(api.get).toHaveBeenCalledWith(
      '/analysis/exams/10/summary',
      {
        params: {},
      }
    )
    expect(result).toEqual(responseData)
  })

  it('includes the variant id when fetching an exam summary', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        exam_id: 10,
        selected_variant_id: 4,
      },
    })

    await getExamSummary(10, 4)

    expect(api.get).toHaveBeenCalledWith(
      '/analysis/exams/10/summary',
      {
        params: {
          variant_id: 4,
        },
      }
    )
  })

  it('sends all supported course-performance filters', async () => {
    const responseData = {
      course_id: 3,
      exam_count: 1,
      exams: [],
    }

    api.get.mockResolvedValueOnce({
      data: responseData,
    })

    const result = await getCoursePerformance(3, {
      section: 'A',
      term: 'Fall',
      year: 2026,
      examTitle: 'Midterm',
    })

    expect(api.get).toHaveBeenCalledWith(
      '/analysis/courses/3/performance',
      {
        params: {
          section: 'A',
          term: 'Fall',
          year: 2026,
          exam_title: 'Midterm',
        },
      }
    )
    expect(result).toEqual(responseData)
  })

  it('removes empty course-performance filter parameters', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        course_id: 3,
        exam_count: 0,
        exams: [],
      },
    })

    await getCoursePerformance(3, {
      section: '',
      term: null,
      year: undefined,
      examTitle: '',
    })

    expect(api.get).toHaveBeenCalledWith(
      '/analysis/courses/3/performance',
      {
        params: {},
      }
    )
  })

  it('keeps populated filters while removing empty filters', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        course_id: 3,
        exam_count: 0,
        exams: [],
      },
    })

    await getCoursePerformance(3, {
      section: 'B',
      term: '',
      year: 2025,
      examTitle: null,
    })

    expect(api.get).toHaveBeenCalledWith(
      '/analysis/courses/3/performance',
      {
        params: {
          section: 'B',
          year: 2025,
        },
      }
    )
  })
})