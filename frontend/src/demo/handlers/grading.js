import { on, fail } from '../router'
import { getState, nextId, logAudit } from '../store'

function studentName(state, studentId) {
  const s = state.rosterStudents.find((r) => r.student_id === studentId)
  return s ? `${s.first_name} ${s.last_name}` : `Student ${studentId}`
}

function gradableQuestionIds(state, examId) {
  return state.examQuestions
    .filter((eq) => eq.exam_id === examId)
    .map((eq) => ({ eq, question: state.questions.find((q) => q.question_id === eq.question_id) }))
    .filter(({ question }) => question && ['short_answer', 'cloze'].includes(question.question_type))
}

export function registerGradingRoutes() {
  on('get', '/grading/exams/:id/questions', ({ params }) => {
    const state = getState()
    const examId = Number(params.id)
    const rows = gradableQuestionIds(state, examId).map(({ eq, question }) => {
      const responses = state.responses.filter((r) => r.exam_question_id === eq.exam_question_id)
      return {
        exam_question_id: eq.exam_question_id,
        question_id: question.question_id,
        question_text: question.question_text,
        question_type: question.question_type,
        points: eq.points,
        accepted_answers: question.accepted_answers,
        response_count: responses.length,
        graded_count: responses.filter((r) => r.graded).length,
        awaiting_count: responses.filter((r) => !r.graded).length,
      }
    })
    return { data: rows }
  })

  on('get', '/grading/exams/:id/questions/:eqId/responses', ({ params }) => {
    const state = getState()
    const eqId = Number(params.eqId)
    const responses = state.responses.filter((r) => r.exam_question_id === eqId)
    return {
      data: responses.map((r) => {
        const grader = state.users.find((u) => u.user_id === r.graded_by_user_id)
        return {
          response_id: r.response_id,
          student_id: r.student_id,
          student_name: studentName(state, r.student_id),
          free_text: r.free_text ?? null,
          blanks: r.blanks ?? null,
          marks: r.marks_awarded,
          marks_awarded: r.marks_awarded,
          graded: r.graded,
          grader_comment: r.grader_comment,
          graded_by: grader ? `${grader.first_name} ${grader.last_name}` : null,
        }
      }),
    }
  })

  on('put', '/grading/responses/:responseId/marks', ({ params, body, auth }) => {
    const state = getState()
    const response = state.responses.find((r) => r.response_id === Number(params.responseId))
    if (!response) fail(404, 'Response not found')
    response.marks_awarded = body.marks ?? 0
    response.blanks = body.blanks ?? response.blanks
    response.grader_comment = body.grader_comment ?? null
    response.graded = true
    response.graded_by_user_id = auth?.user_id ?? null
    return { data: response }
  })

  on('post', '/grading/exams/:id/questions/:eqId/record-remaining', ({ params }) => {
    const state = getState()
    const remaining = state.responses.filter((r) => r.exam_question_id === Number(params.eqId) && !r.graded)
    remaining.forEach((r) => {
      r.marks_awarded = 0
      r.graded = true
      r.grader_comment = 'Recorded as incorrect (no submission graded individually).'
    })
    return { data: { updated: remaining.length } }
  })

  on('get', '/grading/exams/:id/responses', ({ params, query }) => {
    const state = getState()
    const examId = Number(params.id)
    const search = (query.search || '').toLowerCase()
    let responses = state.responses.filter((r) => r.exam_id === examId)
    if (search) {
      responses = responses.filter((r) => studentName(state, r.student_id).toLowerCase().includes(search))
    }
    return { data: responses.map((r) => ({ ...r, student_name: studentName(state, r.student_id) })) }
  })

  on('patch', '/grading/responses/:responseId', ({ params, body, auth }) => {
    const state = getState()
    const response = state.responses.find((r) => r.response_id === Number(params.responseId))
    if (!response) fail(404, 'Response not found')
    const previousMarks = response.marks_awarded
    response.marks_awarded = body.marks ?? response.marks_awarded
    response.graded_by_user_id = auth?.user_id ?? null

    state.gradeHistory.unshift({
      history_id: nextId('grade'),
      response_id: response.response_id,
      previous_marks: previousMarks,
      new_marks: response.marks_awarded,
      reason: body.reason ?? null,
      changed_by: auth?.email ?? null,
      changed_at: new Date().toISOString(),
      exam_question_id: response.exam_question_id,
    })
    logAudit({ actor_email: auth?.email, action: 'grading.regrade', details: `Regraded response ${response.response_id}`, target_type: 'response' })
    return { data: response }
  })

  on('get', '/grading/responses/:responseId/history', ({ params }) => {
    const state = getState()
    return { data: state.gradeHistory.filter((h) => h.response_id === Number(params.responseId)) }
  })

  on('get', '/grading/exams/:id/grade-history', ({ query }) => {
    const state = getState()
    let rows = state.gradeHistory
    if (query.exam_question_id) rows = rows.filter((h) => String(h.exam_question_id) === String(query.exam_question_id))
    const limit = Number(query.limit) || 50
    const offset = Number(query.offset) || 0
    return { data: rows.slice(offset, offset + limit) }
  })
}
