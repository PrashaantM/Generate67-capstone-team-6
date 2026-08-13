import { on, fail } from '../router'
import { getState, nextId, logAudit } from '../store'

function examOut(state, exam) {
  const course = state.courses.find((c) => c.course_id === exam.course_id)
  const offering = state.offerings.find((o) => o.offering_id === exam.offering_id)
  return {
    ...exam,
    course_name: course?.course_name ?? null,
    course_code: course?.course_code ?? null,
    course_status: course?.status ?? null,
    offering_section: offering?.section ?? null,
    offering_term: offering?.term ?? null,
    offering_year: offering?.year ?? null,
    offering_status: offering?.status ?? null,
    can_view_analytics: exam.status === 'analytics_available' || exam.status === 'archived',
  }
}

function examQuestionOut(state, eq) {
  const question = state.questions.find((q) => q.question_id === eq.question_id)
  return { ...eq, question }
}

export function registerExamRoutes() {
  on('get', '/instructor/exams/upcoming', () => {
    const state = getState()
    return { data: state.exams.filter((e) => e.status !== 'archived').map((e) => examOut(state, e)) }
  })

  on('get', '/exams', ({ query }) => {
    const state = getState()
    let exams = state.exams
    if (query.status) exams = exams.filter((e) => e.status === query.status)
    if (query.course_id) exams = exams.filter((e) => String(e.course_id) === String(query.course_id))
    if (query.offering_id) exams = exams.filter((e) => String(e.offering_id) === String(query.offering_id))
    return { data: exams.map((e) => examOut(state, e)) }
  })

  on('get', '/exams/:id', ({ params }) => {
    const state = getState()
    const exam = state.exams.find((e) => e.exam_id === Number(params.id))
    if (!exam) fail(404, 'Exam not found')
    return { data: examOut(state, exam) }
  })

  on('post', '/exams', ({ body, auth }) => {
    const state = getState()
    const duplicateTitle = state.exams.some(
      (e) => e.offering_id === body.offering_id && e.exam_title.toLowerCase() === (body.exam_title || '').toLowerCase()
    )
    if (duplicateTitle) fail(409, 'An exam with this title already exists for this Course Offering')

    const exam = {
      exam_id: nextId('exam'),
      status: 'draft',
      created_by_user_id: auth?.user_id ?? null,
      ...body,
    }
    state.exams.push(exam)
    state.constructionConfigs[exam.exam_id] = { exam_id: exam.exam_id, mode: 'manual', variant_count: 1, strategy: 'both', random_seed: Math.floor(Math.random() * 1e6) }
    logAudit({ actor_email: auth?.email, action: 'exam.create', details: `Created exam ${exam.exam_title}`, target_label: exam.exam_title, target_type: 'exam' })
    return { data: examOut(state, exam), status: 201 }
  })

  on('patch', '/exams/:id', ({ params, body }) => {
    const state = getState()
    const exam = state.exams.find((e) => e.exam_id === Number(params.id))
    if (!exam) fail(404, 'Exam not found')
    Object.assign(exam, body)
    return { data: examOut(state, exam) }
  })

  on('delete', '/exams/:id', ({ params }) => {
    const state = getState()
    state.exams = state.exams.filter((e) => e.exam_id !== Number(params.id))
    return { data: { message: 'Deleted' } }
  })

  on('post', '/exams/:id/duplicate', ({ params, body, auth }) => {
    const state = getState()
    const source = state.exams.find((e) => e.exam_id === Number(params.id))
    if (!source) fail(404, 'Exam not found')
    const copy = { ...source, exam_id: nextId('exam'), exam_title: body.new_title || `${source.exam_title} (Copy)`, status: 'draft' }
    state.exams.push(copy)
    state.examQuestions
      .filter((eq) => eq.exam_id === source.exam_id)
      .forEach((eq) => state.examQuestions.push({ ...eq, exam_question_id: nextId('examQuestion'), exam_id: copy.exam_id }))
    logAudit({ actor_email: auth?.email, action: 'exam.duplicate', details: `Duplicated exam ${source.exam_title}`, target_label: copy.exam_title, target_type: 'exam' })
    return { data: examOut(state, copy), status: 201 }
  })

  on('post', '/exams/:id/unarchive', ({ params }) => {
    const state = getState()
    const exam = state.exams.find((e) => e.exam_id === Number(params.id))
    if (!exam) fail(404, 'Exam not found')
    exam.status = 'ready'
    return { data: examOut(state, exam) }
  })

  // --- exam questions ---

  on('get', '/exams/:id/available-questions', ({ params }) => {
    const state = getState()
    const exam = state.exams.find((e) => e.exam_id === Number(params.id))
    const attachedIds = new Set(state.examQuestions.filter((eq) => eq.exam_id === Number(params.id)).map((eq) => eq.question_id))
    const bankIds = new Set(state.banks.filter((b) => b.course_id === exam?.course_id).map((b) => b.bank_id))
    const available = state.questions.filter((q) => bankIds.has(q.bank_id) && q.status === 'active' && !attachedIds.has(q.question_id))
    return { data: available }
  })

  on('get', '/exams/:id/questions', ({ params }) => {
    const state = getState()
    const rows = state.examQuestions
      .filter((eq) => eq.exam_id === Number(params.id))
      .sort((a, b) => a.position - b.position)
    return { data: rows.map((eq) => examQuestionOut(state, eq)) }
  })

  on('post', '/exams/:id/questions/bulk', ({ params, body }) => {
    const state = getState()
    const examId = Number(params.id)
    const existing = state.examQuestions.filter((eq) => eq.exam_id === examId)
    let position = existing.length
    const ids = body.question_ids || []
    const created = ids.map((questionId) => {
      position += 1
      const question = state.questions.find((q) => q.question_id === questionId)
      const eq = { exam_question_id: nextId('examQuestion'), exam_id: examId, question_id: questionId, position, points: question?.points ?? 1 }
      state.examQuestions.push(eq)
      return examQuestionOut(state, eq)
    })
    return { data: created, status: 201 }
  })

  on('patch', '/exams/:id/questions/reorder', ({ body }) => {
    const state = getState()
    const order = body.exam_question_ids || body.order || []
    order.forEach((eqId, i) => {
      const eq = state.examQuestions.find((row) => row.exam_question_id === eqId)
      if (eq) eq.position = i + 1
    })
    return { data: { message: 'Reordered' } }
  })

  on('patch', '/exams/:id/questions/:eqId', ({ params, body }) => {
    const state = getState()
    const eq = state.examQuestions.find((row) => row.exam_question_id === Number(params.eqId))
    if (!eq) fail(404, 'Exam question not found')
    Object.assign(eq, body)
    return { data: examQuestionOut(state, eq) }
  })

  on('delete', '/exams/:id/questions/:eqId', ({ params }) => {
    const state = getState()
    state.examQuestions = state.examQuestions.filter((row) => row.exam_question_id !== Number(params.eqId))
    return { data: { message: 'Removed' } }
  })

  // --- construction config / pools ---

  on('get', '/exams/:id/construction-config', ({ params }) => {
    const state = getState()
    return { data: state.constructionConfigs[params.id] || { exam_id: Number(params.id), mode: 'manual', variant_count: 1, strategy: 'both' } }
  })

  on('put', '/exams/:id/construction-config', ({ params, body }) => {
    const state = getState()
    state.constructionConfigs[params.id] = { ...state.constructionConfigs[params.id], ...body, exam_id: Number(params.id) }
    return { data: state.constructionConfigs[params.id] }
  })

  on('patch', '/exams/:id/construction-config', ({ params, body }) => {
    const state = getState()
    state.constructionConfigs[params.id] = { ...state.constructionConfigs[params.id], ...body, exam_id: Number(params.id) }
    return { data: state.constructionConfigs[params.id] }
  })

  on('post', '/exams/:id/construction-config/random-seed', ({ params }) => {
    const state = getState()
    const seed = Math.floor(Math.random() * 1e6)
    if (state.constructionConfigs[params.id]) state.constructionConfigs[params.id].random_seed = seed
    return { data: { random_seed: seed } }
  })

  on('get', '/exams/:id/question-pools', ({ params }) => {
    const state = getState()
    return { data: state.pools.filter((p) => p.exam_id === Number(params.id)) }
  })

  on('post', '/exams/:id/question-pools', ({ params, body }) => {
    const state = getState()
    const pool = { pool_id: nextId('pool'), exam_id: Number(params.id), ...body }
    state.pools.push(pool)
    return { data: pool, status: 201 }
  })

  on('delete', '/exams/:id/question-pools/:poolId', ({ params }) => {
    const state = getState()
    state.pools = state.pools.filter((p) => p.pool_id !== Number(params.poolId))
    return { data: { message: 'Removed' } }
  })

  on('get', '/exams/:id/pool-availability', ({ params }) => {
    const state = getState()
    const exam = state.exams.find((e) => e.exam_id === Number(params.id))
    const bankIds = new Set(state.banks.filter((b) => b.course_id === exam?.course_id).map((b) => b.bank_id))
    const available = state.questions.filter((q) => bankIds.has(q.bank_id) && q.status === 'active')
    return {
      data: {
        total_available: available.length,
        by_difficulty: {
          easy: available.filter((q) => q.difficulty === 'easy').length,
          medium: available.filter((q) => q.difficulty === 'medium').length,
          hard: available.filter((q) => q.difficulty === 'hard').length,
        },
      },
    }
  })

  on('post', '/exams/:id/preview-selection', ({ params }) => {
    const state = getState()
    const exam = state.exams.find((e) => e.exam_id === Number(params.id))
    const bankIds = new Set(state.banks.filter((b) => b.course_id === exam?.course_id).map((b) => b.bank_id))
    const candidates = state.questions.filter((q) => bankIds.has(q.bank_id) && q.status === 'active')
    return { data: { questions: candidates.slice(0, 10) } }
  })

  on('post', '/exams/:id/auto-generate', ({ params, body }) => {
    const state = getState()
    const examId = Number(params.id)
    const exam = state.exams.find((e) => e.exam_id === examId)
    const bankIds = new Set(state.banks.filter((b) => b.course_id === exam?.course_id).map((b) => b.bank_id))
    const pool = state.questions.filter((q) => bankIds.has(q.bank_id) && q.status === 'active')
    const count = Math.min(body.question_count || pool.length, pool.length)
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count)

    state.examQuestions = state.examQuestions.filter((eq) => eq.exam_id !== examId)
    const created = shuffled.map((q, i) => {
      const eq = { exam_question_id: nextId('examQuestion'), exam_id: examId, question_id: q.question_id, position: i + 1, points: q.points }
      state.examQuestions.push(eq)
      return examQuestionOut(state, eq)
    })
    return { data: created }
  })

  on('post', '/exams/:id/questions/reconcile-preview', () => ({ data: { additions: [], removals: [], conflicts: [] } }))
  on('post', '/exams/:id/questions/reconcile-apply', () => ({ data: { message: 'Reconciled' } }))

  on('get', '/exams/:id/parameter-history', () => ({ data: [] }))

  // --- presets ---

  on('get', '/exam-presets', () => {
    const state = getState()
    return { data: state.presets }
  })

  on('post', '/exam-presets', ({ body }) => {
    const state = getState()
    const preset = { preset_id: nextId('preset'), ...body }
    state.presets.push(preset)
    return { data: preset, status: 201 }
  })

  on('delete', '/exam-presets/:id', ({ params }) => {
    const state = getState()
    state.presets = state.presets.filter((p) => p.preset_id !== Number(params.id))
    return { data: { message: 'Deleted' } }
  })

  on('post', '/exams/:id/apply-preset/:presetId', ({ params }) => {
    const state = getState()
    const preset = state.presets.find((p) => p.preset_id === Number(params.presetId))
    if (!preset) fail(404, 'Preset not found')
    state.constructionConfigs[params.id] = { ...state.constructionConfigs[params.id], ...preset, exam_id: Number(params.id) }
    return { data: state.constructionConfigs[params.id] }
  })
}
