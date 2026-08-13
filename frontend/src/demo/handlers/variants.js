import { on, fail } from '../router'
import { getState, nextId } from '../store'
import { buildDemoTextBlob, buildDemoPdfBlob, respondFile } from '../fileExport'

const VARIANT_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

function shuffled(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function variantOut(variant) {
  return { ...variant }
}

function examQuestionsFor(state, examId) {
  return state.examQuestions.filter((eq) => eq.exam_id === examId).sort((a, b) => a.position - b.position)
}

function buildVariantLines(state, examId, questionOrder) {
  const exam = state.exams.find((e) => e.exam_id === examId)
  const lines = [`Exam: ${exam?.exam_title ?? ''}`, '']
  questionOrder.forEach((questionId, i) => {
    const question = state.questions.find((q) => q.question_id === questionId)
    if (!question) return
    lines.push(`${i + 1}. [${question.question_type}] ${question.question_text}`)
    ;(question.answer_options || []).forEach((opt, oi) => {
      lines.push(`   ${String.fromCharCode(97 + oi)}) ${opt.option_text}${opt.is_correct ? '  (correct)' : ''}`)
    })
    lines.push('')
  })
  return lines
}

export function registerVariantRoutes() {
  on('get', '/exams/:id/variants', ({ params }) => {
    const state = getState()
    return { data: state.variants.filter((v) => v.exam_id === Number(params.id)).map(variantOut) }
  })

  on('get', '/exams/:id/variants/:variantId', ({ params }) => {
    const state = getState()
    const variant = state.variants.find((v) => v.variant_id === Number(params.variantId))
    if (!variant) fail(404, 'Variant not found')
    return { data: variant }
  })

  on('get', '/exams/:id/variants/:variantId/answer-key', ({ params }) => {
    const state = getState()
    const variant = state.variants.find((v) => v.variant_id === Number(params.variantId))
    if (!variant) fail(404, 'Variant not found')
    const answers = variant.question_order.map((qid) => {
      const q = state.questions.find((x) => x.question_id === qid)
      return { question_id: qid, correct: (q?.answer_options || []).filter((o) => o.is_correct).map((o) => o.option_text) }
    })
    return { data: { variant_id: variant.variant_id, answers } }
  })

  on('get', '/exams/:id/original', ({ params }) => {
    const state = getState()
    const eqs = examQuestionsFor(state, Number(params.id))
    return { data: { exam_id: Number(params.id), question_order: eqs.map((eq) => eq.question_id) } }
  })

  on('get', '/exams/:id/original/answer-key', ({ params }) => {
    const state = getState()
    const eqs = examQuestionsFor(state, Number(params.id))
    const answers = eqs.map((eq) => {
      const q = state.questions.find((x) => x.question_id === eq.question_id)
      return { question_id: eq.question_id, correct: (q?.answer_options || []).filter((o) => o.is_correct).map((o) => o.option_text) }
    })
    return { data: { answers } }
  })

  on('post', '/exams/:id/generate-variants', ({ params, body }) => {
    const state = getState()
    const examId = Number(params.id)
    const config = state.constructionConfigs[examId] || {}
    const job = {
      job_id: nextId('job'),
      exam_id: examId,
      status: 'processing',
      created_at: Date.now(),
      variant_count: body.variant_count || config.variant_count || 1,
      strategy: body.strategy || config.strategy || 'both',
    }
    state.jobs = state.jobs || []
    state.jobs.push(job)
    return { data: { job_id: job.job_id, status: 'queued' } }
  })

  on('get', '/exams/:id/generate-variants/jobs/:jobId', ({ params }) => {
    const state = getState()
    const job = (state.jobs || []).find((j) => j.job_id === Number(params.jobId))
    if (!job) fail(404, 'Job not found')

    if (job.status === 'processing' && Date.now() - job.created_at > 900) {
      const examId = Number(params.id)
      const eqs = examQuestionsFor(state, examId)
      const baseOrder = eqs.map((eq) => eq.question_id)
      state.variants = state.variants.filter((v) => v.exam_id !== examId)
      for (let i = 0; i < job.variant_count; i += 1) {
        state.variants.push({
          variant_id: nextId('variant'),
          exam_id: examId,
          variant_label: VARIANT_LABELS[i] || `V${i + 1}`,
          version_number: 1,
          strategy: job.strategy,
          status: 'generated',
          question_order: job.strategy === 'questions' || job.strategy === 'both' ? shuffled(baseOrder) : baseOrder,
        })
      }
      job.status = 'completed'
    }

    if (job.status === 'completed') {
      return { data: { status: 'completed', result: { variant_count: job.variant_count } } }
    }
    return { data: { status: job.status } }
  })

  // --- variant assignments ---

  on('get', '/exams/:id/variant-assignments', ({ params }) => {
    const state = getState()
    const variantIds = new Set(state.variants.filter((v) => v.exam_id === Number(params.id)).map((v) => v.variant_id))
    return { data: state.variantAssignments.filter((a) => variantIds.has(a.variant_id)) }
  })

  on('put', '/exams/:id/variant-assignments/:studentId', ({ params, body }) => {
    const state = getState()
    const studentId = Number(params.studentId)
    state.variantAssignments = state.variantAssignments.filter((a) => a.student_id !== studentId)
    const assignment = { student_id: studentId, offering_id: body.offering_id, variant_id: body.variant_id }
    state.variantAssignments.push(assignment)
    return { data: assignment }
  })

  on('delete', '/exams/:id/variant-assignments/:studentId', ({ params }) => {
    const state = getState()
    state.variantAssignments = state.variantAssignments.filter((a) => a.student_id !== Number(params.studentId))
    return { data: { message: 'Removed' } }
  })

  // --- exports ---

  on('get', '/exports/:examId/variants/:variantId/:format', async ({ params }) => {
    const state = getState()
    const variant = state.variants.find((v) => v.variant_id === Number(params.variantId))
    if (!variant) fail(404, 'Variant not found')
    const lines = buildVariantLines(state, Number(params.examId), variant.question_order)
    const filename = `exam_${params.examId}_variant_${params.variantId}_instructor_key.${params.format}`
    if (params.format === 'pdf') {
      return respondFile(await buildDemoPdfBlob(`Variant ${variant.variant_label} — Instructor Key`, lines), filename)
    }
    return respondFile(buildDemoTextBlob(['DOCX export is not available in the GitHub Pages demo — showing plain text instead.', '', ...lines]), filename)
  })

  on('get', '/exports/:examId/original/:format', async ({ params }) => {
    const state = getState()
    const eqs = examQuestionsFor(state, Number(params.examId))
    const lines = buildVariantLines(state, Number(params.examId), eqs.map((eq) => eq.question_id))
    const filename = `exam_${params.examId}_original_instructor_key.${params.format}`
    if (params.format === 'pdf') {
      return respondFile(await buildDemoPdfBlob('Original — Instructor Key', lines), filename)
    }
    return respondFile(buildDemoTextBlob(['DOCX export is not available in the GitHub Pages demo — showing plain text instead.', '', ...lines]), filename)
  })
}
