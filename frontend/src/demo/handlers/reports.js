import { on, fail } from '../router'
import { getState } from '../store'
import { buildDemoTextBlob, buildDemoPdfBlob, respondFile } from '../fileExport'

function totalPossible(state, examId) {
  return state.examQuestions.filter((eq) => eq.exam_id === examId).reduce((sum, eq) => sum + (eq.points || 0), 0)
}

function studentScore(state, examId, studentId) {
  const responses = state.responses.filter((r) => r.exam_id === examId && r.student_id === studentId)
  const earned = responses.reduce((sum, r) => sum + (r.marks_awarded || 0), 0)
  const graded = responses.every((r) => r.graded)
  return { earned, graded, response_count: responses.length }
}

function studentDisplay(state, studentId, anonymize) {
  const student = state.rosterStudents.find((s) => s.student_id === studentId)
  if (!student) return { student_id: studentId, name: 'Unknown' }
  if (anonymize) return { student_id: studentId, anonymous_id: student.anonymous_id }
  return { student_id: studentId, name: `${student.first_name} ${student.last_name}`, student_number: student.student_number }
}

export function registerReportRoutes() {
  on('get', '/reports/filters', () => {
    const state = getState()
    return {
      data: {
        courses: state.courses.map((c) => ({ course_id: c.course_id, course_code: c.course_code, course_name: c.course_name })),
        terms: [...new Set(state.offerings.map((o) => o.term))],
        years: [...new Set(state.offerings.map((o) => o.year))],
      },
    }
  })

  on('get', '/reports/offerings/:id/availability', ({ params }) => {
    const state = getState()
    const exams = state.exams.filter((e) => e.offering_id === Number(params.id))
    return { data: { has_results: exams.some((e) => state.responses.some((r) => r.exam_id === e.exam_id)) } }
  })

  on('get', '/reports/exams/:id', ({ params, query }) => {
    const state = getState()
    const examId = Number(params.id)
    const exam = state.exams.find((e) => e.exam_id === examId)
    if (!exam) fail(404, 'Exam not found')
    const anonymize = query.anonymize === 'true'
    const possible = totalPossible(state, examId)
    const studentIds = [...new Set(state.responses.filter((r) => r.exam_id === examId).map((r) => r.student_id))]

    const students = studentIds.map((sid) => {
      const { earned, graded } = studentScore(state, examId, sid)
      return { ...studentDisplay(state, sid, anonymize), score: earned, possible, graded, percentage: possible ? Math.round((earned / possible) * 1000) / 10 : null }
    })

    const gradedScores = students.filter((s) => s.graded).map((s) => s.percentage)
    const average = gradedScores.length ? Math.round((gradedScores.reduce((a, b) => a + b, 0) / gradedScores.length) * 10) / 10 : null

    return {
      data: {
        exam_id: examId,
        exam_title: exam.exam_title,
        possible_points: possible,
        student_count: students.length,
        average_percentage: average,
        fully_graded: students.every((s) => s.graded),
        students,
      },
    }
  })

  on('get', '/reports/exams/:id/students/:studentId', ({ params, query }) => {
    const state = getState()
    const examId = Number(params.id)
    const studentId = Number(params.studentId)
    const anonymize = query.anonymize === 'true'
    const possible = totalPossible(state, examId)
    const { earned, graded } = studentScore(state, examId, studentId)
    const responses = state.responses
      .filter((r) => r.exam_id === examId && r.student_id === studentId)
      .map((r) => {
        const eq = state.examQuestions.find((x) => x.exam_question_id === r.exam_question_id)
        const question = state.questions.find((q) => q.question_id === eq?.question_id)
        return { question_text: question?.question_text, question_type: question?.question_type, points: eq?.points, marks_awarded: r.marks_awarded, graded: r.graded }
      })
    return {
      data: {
        ...studentDisplay(state, studentId, anonymize),
        exam_id: examId,
        score: earned,
        possible,
        percentage: possible ? Math.round((earned / possible) * 1000) / 10 : null,
        graded,
        responses,
      },
    }
  })

  on('get', '/reports/exams/:id/students/:studentId/:format', async ({ params }) => {
    const state = getState()
    const student = state.rosterStudents.find((s) => s.student_id === Number(params.studentId))
    const exam = state.exams.find((e) => e.exam_id === Number(params.id))
    const { earned } = studentScore(state, Number(params.id), Number(params.studentId))
    const lines = [`Student: ${student?.first_name ?? ''} ${student?.last_name ?? ''}`, `Score: ${earned} / ${totalPossible(state, Number(params.id))}`]
    const filename = `exam_${params.id}_student_${params.studentId}_report.${params.format}`
    if (params.format === 'pdf') {
      return respondFile(await buildDemoPdfBlob(`${exam?.exam_title ?? 'Exam'} — Student Report`, lines), filename)
    }
    return respondFile(buildDemoTextBlob(lines), filename)
  })

  on('post', '/reports/exams/:id/bulk/:format', () => {
    return respondFile(
      buildDemoTextBlob(['Bulk report export is not available in the GitHub Pages demo.', 'Download individual student reports instead.']),
      `exam_${1}_reports.${'txt'}`
    )
  })

  // --- analysis ---

  on('get', '/analysis/exams/:id/similarity', () => ({ data: { pairs: [], message: 'Similarity analysis needs a larger response set than this demo seeds.' } }))

  on('get', '/analysis/exams/:id/summary', ({ params }) => {
    const state = getState()
    const examId = Number(params.id)
    const examQuestions = state.examQuestions.filter((eq) => eq.exam_id === examId)
    const items = examQuestions.map((eq) => {
      const question = state.questions.find((q) => q.question_id === eq.question_id)
      const responses = state.responses.filter((r) => r.exam_question_id === eq.exam_question_id && r.graded)
      const avg = responses.length ? responses.reduce((s, r) => s + (r.marks_awarded || 0), 0) / responses.length / (eq.points || 1) : null
      return {
        exam_question_id: eq.exam_question_id,
        question_text: question?.question_text,
        question_type: question?.question_type,
        points: eq.points,
        response_count: responses.length,
        average_percent_correct: avg == null ? null : Math.round(avg * 1000) / 10,
      }
    })
    return { data: { exam_id: examId, items } }
  })

  on('get', '/analysis/courses/:id/performance', ({ params }) => {
    const state = getState()
    const exams = state.exams.filter((e) => e.course_id === Number(params.id))
    const data = exams.map((exam) => {
      const possible = totalPossible(state, exam.exam_id)
      const studentIds = [...new Set(state.responses.filter((r) => r.exam_id === exam.exam_id).map((r) => r.student_id))]
      const scores = studentIds
        .map((sid) => studentScore(state, exam.exam_id, sid))
        .filter((s) => s.graded)
        .map((s) => (possible ? (s.earned / possible) * 100 : 0))
      return {
        exam_id: exam.exam_id,
        exam_title: exam.exam_title,
        average_percentage: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
      }
    })
    return { data: { exams: data } }
  })
}
