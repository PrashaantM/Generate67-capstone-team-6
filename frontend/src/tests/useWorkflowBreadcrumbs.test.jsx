import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fetchCourse,
  fetchCourseOfferings,
  fetchCourses,
} from '../api/courses'
import { fetchQuestionBanks } from '../api/question_bank'
import { fetchExam } from '../api/exams'
import { resolveWorkflowBreadcrumb } from '../hooks/useWorkflowBreadcrumbs'

vi.mock('../api/courses', () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  fetchCourses: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
}))

vi.mock('../api/exams', () => ({
  fetchExam: vi.fn(),
}))

const course = {
  course_id: 1,
  course_code: 'COSC 499',
  course_name: 'Capstone Project',
}

const offering = {
  offering_id: 10,
  course_id: 1,
  term: 'Winter',
  year: 2026,
  section: '001',
}

beforeEach(() => {
  vi.clearAllMocks()

  fetchCourses.mockResolvedValue({
    data: [course],
  })

  fetchCourse.mockResolvedValue({
    data: course,
  })

  fetchCourseOfferings.mockResolvedValue({
    data: [offering],
  })

  fetchQuestionBanks.mockResolvedValue({
    data: [],
  })

  fetchExam.mockResolvedValue({
    exam_id: 5,
    offering_id: 10,
    exam_title: 'Midterm Exam',
  })
})

describe('resolveWorkflowBreadcrumb', () => {
  it('builds a course breadcrumb using the course code', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb('/courses/1')

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'COSC 499',
      },
    ])

    expect(fetchCourse).toHaveBeenCalledWith('1')
  })

  it('builds a course question banks breadcrumb', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb('/courses/1/banks')

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'COSC 499',
        to: '/courses/1',
      },
      {
        label: 'Question Banks',
      },
    ])
  })

  it('builds a roster breadcrumb with course and offering context', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb(
      '/offerings/10/roster'
    )

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'COSC 499',
        to: '/courses/1',
      },
      {
        label: 'Winter 2026 · Section 001',
        to: '/courses/1?offering=10',
      },
      {
        label: 'Student Roster',
      },
    ])

    expect(fetchCourses).toHaveBeenCalledTimes(1)
    expect(fetchCourseOfferings).toHaveBeenCalledWith(1)
  })

  it('builds a question bank detail breadcrumb', async () => {
    fetchQuestionBanks.mockResolvedValue({
      data: [
        {
          bank_id: 12,
          course_id: 1,
          bank_name: 'Midterm Questions',
        },
      ],
    })

    const breadcrumb = await resolveWorkflowBreadcrumb('/banks/12')

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'COSC 499',
        to: '/courses/1',
      },
      {
        label: 'Midterm Questions',
      },
    ])

    expect(fetchQuestionBanks).toHaveBeenCalledWith(1)
  })

  it('builds an exam detail breadcrumb with its offering context', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb('/exams/5')

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'COSC 499',
        to: '/courses/1',
      },
      {
        label: 'Winter 2026 · Section 001',
        to: '/courses/1?offering=10',
      },
      {
        label: 'Midterm Exam',
      },
    ])

    expect(fetchExam).toHaveBeenCalledWith('5')
  })

  it('builds an exam builder breadcrumb with the exam as a parent link', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb('/exams/5/build')

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'COSC 499',
        to: '/courses/1',
      },
      {
        label: 'Winter 2026 · Section 001',
        to: '/courses/1?offering=10',
      },
      {
        label: 'Midterm Exam',
        to: '/exams/5',
      },
      {
        label: 'Exam Builder',
      },
    ])
  })

  it('builds an exam analysis breadcrumb with the exam as a parent link', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb(
      '/exams/5/analysis'
    )

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'COSC 499',
        to: '/courses/1',
      },
      {
        label: 'Winter 2026 · Section 001',
        to: '/courses/1?offering=10',
      },
      {
        label: 'Midterm Exam',
        to: '/exams/5',
      },
      {
        label: 'Exam Analysis',
      },
    ])
  })

  it('builds a create exam breadcrumb without making API requests', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb('/exams/new')

    expect(breadcrumb).toEqual([
      {
        label: 'Exams',
        to: '/exams',
      },
      {
        label: 'Create Exam',
      },
    ])

    expect(fetchExam).not.toHaveBeenCalled()
    expect(fetchCourses).not.toHaveBeenCalled()
    expect(fetchCourseOfferings).not.toHaveBeenCalled()
  })

  it('uses the course name when the course code is unavailable', async () => {
    fetchCourse.mockResolvedValue({
      data: {
        course_id: 1,
        course_code: '',
        course_name: 'Capstone Project',
      },
    })

    const breadcrumb = await resolveWorkflowBreadcrumb('/courses/1')

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'Capstone Project',
      },
    ])
  })

  it('keeps the current breadcrumb item non-clickable', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb('/exams/5/build')
    const currentItem = breadcrumb[breadcrumb.length - 1]

    expect(currentItem).toEqual({
      label: 'Exam Builder',
    })

    expect(currentItem).not.toHaveProperty('to')
  })

  it('returns an empty breadcrumb for a top-level route', async () => {
    const breadcrumb = await resolveWorkflowBreadcrumb('/dashboard')

    expect(breadcrumb).toEqual([])
  })

  it('uses a safe roster fallback when the offering cannot be found', async () => {
    fetchCourseOfferings.mockResolvedValue({
      data: [],
    })

    const breadcrumb = await resolveWorkflowBreadcrumb(
      '/offerings/999/roster'
    )

    expect(breadcrumb).toEqual([
      {
        label: 'Courses',
        to: '/courses',
      },
      {
        label: 'Student Roster',
      },
    ])
  })

  it('uses a safe question bank fallback when the bank cannot be found', async () => {
    fetchQuestionBanks.mockResolvedValue({
      data: [],
    })

    const breadcrumb = await resolveWorkflowBreadcrumb('/banks/999')

    expect(breadcrumb).toEqual([
      {
        label: 'Question Banks',
        to: '/question-banks',
      },
      {
        label: 'Question Bank',
      },
    ])
  })
})