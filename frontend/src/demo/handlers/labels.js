import { on, fail } from '../router'
import { getState, nextId } from '../store'

const DEFAULT_COLORS = ['#4f7cff', '#e0a72e', '#2ea36f', '#c94f4f', '#8a5cf6']

export function registerLabelRoutes() {
  on('get', '/courses/:id/labels', ({ params }) => {
    const state = getState()
    return { data: state.labels.filter((l) => l.course_id === Number(params.id)) }
  })

  on('post', '/courses/:id/labels', ({ params, body }) => {
    const state = getState()
    const label = {
      label_id: nextId('label'),
      course_id: Number(params.id),
      name: body.name,
      color: body.color || DEFAULT_COLORS[state.labels.length % DEFAULT_COLORS.length],
    }
    state.labels.push(label)
    return { data: label, status: 201 }
  })

  on('patch', '/labels/:id', ({ params, body }) => {
    const state = getState()
    const label = state.labels.find((l) => l.label_id === Number(params.id))
    if (!label) fail(404, 'Label not found')
    Object.assign(label, body)
    return { data: label }
  })

  on('delete', '/labels/:id', ({ params }) => {
    const state = getState()
    state.labels = state.labels.filter((l) => l.label_id !== Number(params.id))
    state.questions.forEach((q) => {
      q.label_ids = (q.label_ids || []).filter((id) => id !== Number(params.id))
    })
    return { data: { message: 'Deleted' } }
  })

  on('get', '/banks/:bankId/questions/:questionId/labels', ({ params }) => {
    const state = getState()
    const question = state.questions.find((q) => q.question_id === Number(params.questionId))
    if (!question) fail(404, 'Question not found')
    const ids = question.label_ids || []
    return { data: state.labels.filter((l) => ids.includes(l.label_id)) }
  })

  on('post', '/banks/:bankId/questions/:questionId/labels', ({ params, body }) => {
    const state = getState()
    const question = state.questions.find((q) => q.question_id === Number(params.questionId))
    if (!question) fail(404, 'Question not found')
    question.label_ids = Array.from(new Set([...(question.label_ids || []), Number(body.label_id)]))
    return { data: state.labels.filter((l) => question.label_ids.includes(l.label_id)) }
  })

  on('delete', '/banks/:bankId/questions/:questionId/labels/:labelId', ({ params }) => {
    const state = getState()
    const question = state.questions.find((q) => q.question_id === Number(params.questionId))
    if (!question) fail(404, 'Question not found')
    question.label_ids = (question.label_ids || []).filter((id) => id !== Number(params.labelId))
    return { data: { message: 'Removed' } }
  })

  on('get', '/banks/:bankId/questions/:questionId/labels/history', () => ({ data: [] }))

  on('get', '/banks/:bankId/questions/:questionId/exam-usage', ({ params }) => {
    const state = getState()
    const usages = state.examQuestions
      .filter((eq) => eq.question_id === Number(params.questionId))
      .map((eq) => state.exams.find((e) => e.exam_id === eq.exam_id))
      .filter(Boolean)
    return { data: usages.map((e) => ({ exam_id: e.exam_id, exam_title: e.exam_title, status: e.status })) }
  })
}
