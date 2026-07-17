import { useEffect, useState } from 'react'
import {
  fetchCourse,
  fetchCourseOfferings,
  fetchCourses,
} from '../api/courses'
import { fetchQuestionBanks } from '../api/question_bank'
import { fetchExam } from '../api/exams'

function courseLabel(course) {
  return course.course_code || course.course_name || 'Course'
}

function offeringLabel(offering) {
  return `${offering.term} ${offering.year} · Section ${offering.section}`
}

async function findOffering(offeringId) {
  const coursesResponse = await fetchCourses()
  const courses = coursesResponse.data || []

  for (const course of courses) {
    const offeringsResponse = await fetchCourseOfferings(course.course_id)
    const offering = (offeringsResponse.data || []).find(
      (item) => String(item.offering_id) === String(offeringId)
    )

    if (offering) {
      return { course, offering }
    }
  }

  return null
}

async function findQuestionBank(bankId) {
  const coursesResponse = await fetchCourses()
  const courses = coursesResponse.data || []

  for (const course of courses) {
    const banksResponse = await fetchQuestionBanks(course.course_id)
    const bank = (banksResponse.data || []).find(
      (item) => String(item.bank_id) === String(bankId)
    )

    if (bank) {
      return { course, bank }
    }
  }

  return null
}

async function resolveCourseBreadcrumb(courseId, segments) {
  const courseResponse = await fetchCourse(courseId)
  const course = courseResponse.data

  const crumbs = [
    { label: 'Courses', to: '/courses' },
  ]

  if (segments[2] === 'banks') {
    crumbs.push({
      label: courseLabel(course),
      to: `/courses/${courseId}`,
    })
    crumbs.push({ label: 'Question Banks' })
    return crumbs
  }

  crumbs.push({ label: courseLabel(course) })
  return crumbs
}

async function resolveOfferingBreadcrumb(offeringId, currentLabel) {
  const result = await findOffering(offeringId)

  if (!result) {
    return [
      { label: 'Courses', to: '/courses' },
      { label: currentLabel },
    ]
  }

  const { course, offering } = result

  return [
    { label: 'Courses', to: '/courses' },
    {
      label: courseLabel(course),
      to: `/courses/${course.course_id}`,
    },
    {
      label: offeringLabel(offering),
      to: `/courses/${course.course_id}?offering=${offering.offering_id}`,
    },
    { label: currentLabel },
  ]
}

async function resolveBankBreadcrumb(bankId) {
  const result = await findQuestionBank(bankId)

  if (!result) {
    return [
      { label: 'Question Banks', to: '/question-banks' },
      { label: 'Question Bank' },
    ]
  }

  const { course, bank } = result

  return [
    { label: 'Courses', to: '/courses' },
    {
      label: courseLabel(course),
      to: `/courses/${course.course_id}`,
    },
    { label: bank.bank_name || 'Question Bank' },
  ]
}

async function resolveExamBreadcrumb(examId, segments) {
  const exam = await fetchExam(examId)
  const result = await findOffering(exam.offering_id)

  const currentLabel =
    segments[2] === 'edit'
      ? 'Edit Exam'
      : segments[2] === 'build'
        ? 'Exam Builder'
        : segments[2] === 'analysis'
          ? 'Exam Analysis'
          : exam.exam_title || 'Exam Details'

  if (!result) {
    const crumbs = [
      { label: 'Exams', to: '/exams' },
    ]

    if (segments.length > 2) {
      crumbs.push({
        label: exam.exam_title || 'Exam Details',
        to: `/exams/${examId}`,
      })
    }

    crumbs.push({ label: currentLabel })
    return crumbs
  }

  const { course, offering } = result

  const crumbs = [
    { label: 'Courses', to: '/courses' },
    {
      label: courseLabel(course),
      to: `/courses/${course.course_id}`,
    },
    {
      label: offeringLabel(offering),
      to: `/courses/${course.course_id}?offering=${offering.offering_id}`,
    },
  ]

  if (segments.length > 2) {
    crumbs.push({
      label: exam.exam_title || 'Exam Details',
      to: `/exams/${examId}`,
    })
  }

  crumbs.push({ label: currentLabel })
  return crumbs
}

export async function resolveWorkflowBreadcrumb(pathname) {
  const segments = pathname.split('/').filter(Boolean)

  if (segments[0] === 'courses' && segments[1]) {
    return resolveCourseBreadcrumb(segments[1], segments)
  }

  if (segments[0] === 'offerings' && segments[2] === 'roster') {
    return resolveOfferingBreadcrumb(segments[1], 'Student Roster')
  }

  if (segments[0] === 'banks' && segments[1]) {
    return resolveBankBreadcrumb(segments[1])
  }

  if (segments[0] === 'exams' && segments[1] === 'new') {
    return [
      { label: 'Exams', to: '/exams' },
      { label: 'Create Exam' },
    ]
  }

  if (segments[0] === 'exams' && segments[1]) {
    return resolveExamBreadcrumb(segments[1], segments)
  }

  return []
}

export default function useWorkflowBreadcrumbs(pathname, fallbackBreadcrumb) {
  const fallbackKey = JSON.stringify(fallbackBreadcrumb)
  const [breadcrumb, setBreadcrumb] = useState(fallbackBreadcrumb)

  useEffect(() => {
    let active = true

    setBreadcrumb(fallbackBreadcrumb)

    resolveWorkflowBreadcrumb(pathname)
      .then((resolvedBreadcrumb) => {
        if (active && resolvedBreadcrumb.length > 0) {
          setBreadcrumb(resolvedBreadcrumb)
        }
      })
      .catch(() => {
        if (active) {
          setBreadcrumb(fallbackBreadcrumb)
        }
      })

    return () => {
      active = false
    }
    // fallbackKey represents the breadcrumb contents without depending on
    // a new array reference created during each Layout render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, fallbackKey])

  return breadcrumb
}