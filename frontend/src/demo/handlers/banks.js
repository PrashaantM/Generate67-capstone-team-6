import { on, fail } from '../router'
import { getState, nextId, logAudit } from '../store'
import { buildDemoTextBlob, buildDemoPdfBlob, respondFile } from '../fileExport'

function bankSummary(state, bank) {
  const course = state.courses.find((c) => c.course_id === bank.course_id)
  return {
    ...bank,
    question_count: state.questions.filter((q) => q.bank_id === bank.bank_id && q.status !== 'archived').length,
    share_count: 0,
    can_edit: true,
    can_copy: true,
    can_manage_shares: true,
    can_delete_bank: true,
    course_code: course?.course_code ?? null,
    course_name: course?.course_name ?? null,
  }
}

function questionOut(state, q) {
  return {
    ...q,
    labels: (q.label_ids || []).map((id) => state.labels.find((l) => l.label_id === id)).filter(Boolean),
    exam_coverage_count: state.examQuestions.filter((eq) => eq.question_id === q.question_id).length,
  }
}

function buildAnswerOptionsFromPayload(body) {
  if (!Array.isArray(body.answer_options)) return undefined
  const correctIdx = new Set(body.correct_option_indices || [])
  return body.answer_options.map((opt, i) => ({
    answer_option_id: nextId('answerOption'),
    option_text: opt.option_text,
    feedback: opt.feedback ?? null,
    is_correct: correctIdx.has(i),
    is_displayed: true,
  }))
}

function applyQuestionPayload(question, body) {
  const fields = ['question_text', 'difficulty', 'topic', 'learning_outcome', 'status', 'question_type', 'points', 'general_feedback_correct', 'general_feedback_incorrect', 'accepted_answers']
  fields.forEach((f) => {
    if (body[f] !== undefined) question[f] = body[f]
  })
  if (body.label_ids !== undefined) question.label_ids = body.label_ids
  const options = buildAnswerOptionsFromPayload(body)
  if (options) question.answer_options = options
  return question
}

export function registerBankRoutes() {
  on('get', '/banks/:courseId', ({ params, query }) => {
    const state = getState()
    let banks = state.banks.filter((b) => String(b.course_id) === params.courseId)
    if (query.status) banks = banks.filter((b) => b.status === query.status)
    return { data: banks.map((b) => bankSummary(state, b)) }
  })

  on('get', '/banks/shared-with-me', () => ({ data: [] }))

  on('get', '/banks/detail/:bankId', ({ params }) => {
    const state = getState()
    const bank = state.banks.find((b) => b.bank_id === Number(params.bankId))
    if (!bank) fail(404, 'Question bank not found')
    return { data: bankSummary(state, bank) }
  })

  on('post', '/banks', ({ body, auth }) => {
    const state = getState()
    const bank = {
      bank_id: nextId('bank'),
      course_id: body.course_id ?? null,
      bank_name: body.bank_name,
      description: body.description ?? '',
      status: 'active',
      topics: body.topics ?? [],
      learning_outcomes: body.learning_outcomes ?? [],
      created_by_user_id: auth?.user_id ?? null,
    }
    state.banks.push(bank)
    logAudit({ actor_email: auth?.email, action: 'question_bank.create', details: `Created bank ${bank.bank_name}`, target_label: bank.bank_name, target_type: 'question_bank' })
    return { data: bankSummary(state, bank), status: 201 }
  })

  on('patch', '/banks/:id/status', ({ params, body }) => {
    const state = getState()
    const bank = state.banks.find((b) => b.bank_id === Number(params.id))
    if (!bank) fail(404, 'Question bank not found')
    bank.status = body.status
    return { data: bankSummary(state, bank) }
  })

  on('patch', '/banks/:id', ({ params, body }) => {
    const state = getState()
    const bank = state.banks.find((b) => b.bank_id === Number(params.id))
    if (!bank) fail(404, 'Question bank not found')
    Object.assign(bank, body)
    return { data: bankSummary(state, bank) }
  })

  on('delete', '/banks/:id', ({ params }) => {
    const state = getState()
    state.banks = state.banks.filter((b) => b.bank_id !== Number(params.id))
    state.questions = state.questions.filter((q) => q.bank_id !== Number(params.id))
    return { data: { message: 'Deleted' } }
  })

  on('post', '/banks/:id/duplicate', ({ params, body }) => {
    const state = getState()
    const source = state.banks.find((b) => b.bank_id === Number(params.id))
    if (!source) fail(404, 'Question bank not found')
    const copy = {
      ...source,
      bank_id: nextId('bank'),
      bank_name: body.new_name || `${source.bank_name} (Copy)`,
      course_id: body.target_course_id ?? source.course_id,
    }
    state.banks.push(copy)
    const sourceQuestions = state.questions.filter((q) => q.bank_id === source.bank_id)
    sourceQuestions.forEach((q) => {
      state.questions.push({ ...q, question_id: nextId('question'), bank_id: copy.bank_id })
    })
    return { data: bankSummary(state, copy), status: 201 }
  })

  on('get', '/banks/:id/shares', () => ({ data: [] }))
  on('post', '/banks/:id/shares', ({ body }) => ({ data: { email: body.email, permission: body.permission || 'view' }, status: 201 }))
  on('patch', '/banks/:id/shares/:userId', ({ body }) => ({ data: body }))
  on('delete', '/banks/:id/shares/:userId', () => ({ data: { message: 'Removed' } }))
  on('get', '/banks/:id/history', () => ({ data: [] }))

  on('get', '/banks/:id/export', ({ params }) => {
    const state = getState()
    const bank = state.banks.find((b) => b.bank_id === Number(params.id))
    const questions = state.questions.filter((q) => q.bank_id === Number(params.id))
    const lines = [
      `Question Bank Export (Demo) — ${bank?.bank_name ?? ''}`,
      '',
      ...questions.map((q, i) => `${i + 1}. [${q.question_type}] ${q.question_text}`),
    ]
    return respondFile(buildDemoTextBlob(lines), `question_bank_${params.id}_export.txt`)
  })

  on('get', '/banks/exports/bulk', () => {
    return respondFile(
      buildDemoTextBlob(['Bulk question bank export is not available in the GitHub Pages demo.', 'Use a single bank export instead.']),
      'question_banks_export.txt'
    )
  })

  on('post', '/banks/import', async ({ body, auth }) => {
    const result = await importQuestionsFromForm(body, body.get('course_id') ? Number(body.get('course_id')) : null, auth)
    return { data: result, status: 201 }
  })

  on('post', '/banks/:id/questions/import', async ({ params, body, auth }) => {
    const result = await importQuestionsFromForm(body, Number(params.id), auth)
    return { data: result, status: 201 }
  })

  // --- Questions ---

  on('get', '/banks/:bankId/questions', ({ params, query }) => {
    const state = getState()
    const status = query.status || 'active'
    const questions = state.questions.filter(
      (q) => String(q.bank_id) === params.bankId && (status === 'all' || q.status === status)
    )
    return { data: questions.map((q) => questionOut(state, q)) }
  })

  on('post', '/banks/:bankId/questions', ({ params, body }) => {
    const state = getState()
    const question = applyQuestionPayload(
      {
        question_id: nextId('question'),
        bank_id: Number(params.bankId),
        status: 'active',
        label_ids: [],
      },
      body
    )
    state.questions.push(question)
    return { data: questionOut(state, question), status: 201 }
  })

  on('patch', '/banks/:bankId/questions/:questionId', ({ params, body }) => {
    const state = getState()
    const question = state.questions.find((q) => q.question_id === Number(params.questionId))
    if (!question) fail(404, 'Question not found')
    applyQuestionPayload(question, body)
    return { data: questionOut(state, question) }
  })

  on('delete', '/banks/:bankId/questions/:questionId', ({ params }) => {
    const state = getState()
    const question = state.questions.find((q) => q.question_id === Number(params.questionId))
    if (!question) fail(404, 'Question not found')
    question.status = 'archived'
    return { data: questionOut(state, question) }
  })
}

async function importQuestionsFromForm(form, bankId, auth) {
  const state = getState()
  const file = form.get('file')
  const text = typeof file?.text === 'function' ? await file.text() : ''
  const { default: Papa } = await import('papaparse')

  let targetBankId = bankId
  if (!targetBankId) {
    const bank = {
      bank_id: nextId('bank'),
      course_id: null,
      bank_name: form.get('bank_name') || 'Imported Bank',
      description: '',
      status: 'active',
      topics: [],
      learning_outcomes: [],
      created_by_user_id: auth?.user_id ?? null,
    }
    state.banks.push(bank)
    targetBankId = bank.bank_id
  }

  const parsed = Papa.parse(text.trim(), { header: true, skipEmptyLines: true })
  let imported = 0
  let skipped = 0

  parsed.data.forEach((row) => {
    const questionText = row.question_text || row.Question || row.text
    if (!questionText) {
      skipped += 1
      return
    }
    const options = ['a', 'b', 'c', 'd']
      .map((letter) => row[`option_${letter}`] || row[`Option${letter.toUpperCase()}`])
      .filter(Boolean)
    const correctLetter = (row.correct_answer || row.Answer || 'a').toString().trim().toLowerCase()
    const correctIndex = ['a', 'b', 'c', 'd'].indexOf(correctLetter)

    state.questions.push({
      question_id: nextId('question'),
      bank_id: targetBankId,
      question_type: options.length ? 'mc' : 'short_answer',
      question_text: questionText,
      difficulty: (row.difficulty || 'medium').toLowerCase(),
      topic: row.topic || '',
      learning_outcome: row.learning_outcome || '',
      status: 'active',
      points: Number(row.points) || 1,
      label_ids: [],
      accepted_answers: options.length ? undefined : [{ answer_text: row.correct_answer || '', blank_key: null }],
      answer_options: options.length
        ? options.map((text, i) => ({
            answer_option_id: nextId('answerOption'),
            option_text: text,
            is_correct: i === correctIndex,
            is_displayed: true,
          }))
        : undefined,
    })
    imported += 1
  })

  logAudit({
    actor_email: auth?.email,
    action: 'question_bank.import',
    details: `Imported ${imported} question(s)${skipped ? `, skipped ${skipped}` : ''}`,
    target_type: 'question_bank',
  })

  return {
    bank_id: targetBankId,
    imported_count: imported,
    skipped_count: skipped,
    validation_summary:
      imported === 0
        ? ['No rows with a recognizable question_text column were found. In the GitHub Pages demo, only CSV files exported from this same demo (or with a `question_text` column, optional `option_a`..`option_d` and `correct_answer`) can be imported.']
        : [],
  }
}
