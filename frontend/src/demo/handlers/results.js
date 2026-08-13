import { on, fail } from '../router'
import { getState, nextId, logAudit } from '../store'

function anonymize(student) {
  return { student_id: student.student_id, anonymous_id: student.anonymous_id, student_number: student.student_number }
}

export function registerResultsRoutes() {
  on('post', '/results/exams/:id/upload', async ({ params, body, auth }) => {
    const state = getState()
    const examId = Number(params.id)
    const exam = state.exams.find((e) => e.exam_id === examId)
    if (!exam) fail(404, 'Exam not found')

    const file = body.get('file')
    const text = typeof file?.text === 'function' ? await file.text() : ''
    const { default: Papa } = await import('papaparse')
    const parsed = Papa.parse(text.trim(), { header: true, skipEmptyLines: true })

    const offeringStudents = state.rosterStudents.filter((s) => s.offering_id === exam.offering_id)
    const examQuestions = state.examQuestions.filter((eq) => eq.exam_id === examId)
    const gradableEqs = examQuestions.filter((eq) => {
      const q = state.questions.find((qq) => qq.question_id === eq.question_id)
      return q && ['short_answer', 'cloze'].includes(q.question_type)
    })

    let studentsImported = 0
    let responsesImported = 0
    let awaitingGrading = 0

    parsed.data.forEach((row) => {
      const studentNumber = row.student_number || row.StudentNumber || row.student_id
      const student = offeringStudents.find((s) => s.student_number === studentNumber)
      if (!student) return
      studentsImported += 1

      examQuestions.forEach((eq) => {
        const alreadyExists = state.responses.some((r) => r.exam_id === examId && r.exam_question_id === eq.exam_question_id && r.student_id === student.student_id)
        if (alreadyExists) return
        const isGradable = gradableEqs.includes(eq)
        state.responses.push({
          response_id: nextId('response'),
          exam_id: examId,
          exam_question_id: eq.exam_question_id,
          student_id: student.student_id,
          free_text: isGradable ? '(demo response)' : undefined,
          selected_option_ids: isGradable ? undefined : [],
          marks_awarded: isGradable ? null : eq.points,
          graded: !isGradable,
          grader_comment: null,
          graded_by_user_id: null,
        })
        responsesImported += 1
        if (isGradable) awaitingGrading += 1
      })
    })

    const upload = {
      upload_id: nextId('upload'),
      exam_id: examId,
      file_name: file?.name || 'upload.csv',
      upload_date: new Date().toISOString(),
      status: studentsImported > 0 ? 'processed' : 'failed',
    }
    state.uploads.push(upload)

    logAudit({ actor_email: auth?.email, action: 'results.upload', details: `Uploaded ${upload.file_name}`, target_label: exam.exam_title, target_type: 'exam' })

    if (studentsImported === 0) {
      fail(422, {
        detail: {
          message: 'No rows matched a student on this offering\'s roster.',
          validation_summary: [`In the GitHub Pages demo, include a "student_number" column matching one of the seeded roster numbers (e.g. ${offeringStudents[0]?.student_number ?? 'S1000001'}).`],
        },
      })
    }

    return {
      data: {
        file_name: upload.file_name,
        status: upload.status,
        students_imported: studentsImported,
        responses_imported: responsesImported,
        responses_awaiting_grading: awaitingGrading,
        validation_summary: [],
        analyze_url: `/exams/${examId}/analysis`,
      },
    }
  })

  on('get', '/results/exams/:id/uploads', ({ params }) => {
    const state = getState()
    return { data: state.uploads.filter((u) => u.exam_id === Number(params.id)) }
  })

  on('delete', '/results/exams/:id', ({ params }) => {
    const state = getState()
    const examId = Number(params.id)
    state.responses = state.responses.filter((r) => r.exam_id !== examId)
    state.uploads = state.uploads.filter((u) => u.exam_id !== examId)
    return { data: { message: 'Results removed' } }
  })

  // --- roster ---

  on('get', '/offerings/:id/roster', ({ params, query }) => {
    const state = getState()
    const students = state.rosterStudents.filter((s) => s.offering_id === Number(params.id))
    return { data: query.anonymize === 'true' ? students.map(anonymize) : students }
  })

  on('post', '/offerings/:id/roster', ({ params, body }) => {
    const state = getState()
    const student = {
      student_id: nextId('rosterStudent'),
      offering_id: Number(params.id),
      anonymous_id: `STU-${nextId('rosterStudent').toString(16).padStart(24, '0')}`,
      ...body,
    }
    state.rosterStudents.push(student)
    return { data: student, status: 201 }
  })

  on('patch', '/offerings/:id/roster/:studentId', ({ params, body }) => {
    const state = getState()
    const student = state.rosterStudents.find((s) => s.student_id === Number(params.studentId))
    if (!student) fail(404, 'Student not found')
    Object.assign(student, body)
    return { data: student }
  })

  on('delete', '/offerings/:id/roster/:studentId', ({ params }) => {
    const state = getState()
    state.rosterStudents = state.rosterStudents.filter((s) => s.student_id !== Number(params.studentId))
    return { data: { message: 'Removed' } }
  })

  on('post', '/offerings/:id/roster/import', async ({ params, body }) => {
    const state = getState()
    const file = body.get('file')
    const text = typeof file?.text === 'function' ? await file.text() : ''
    const { default: Papa } = await import('papaparse')
    const parsed = Papa.parse(text.trim(), { header: true, skipEmptyLines: true })

    let added = 0
    const errors = []
    parsed.data.forEach((row, i) => {
      const studentNumber = row.student_number || row.StudentNumber
      if (!studentNumber) {
        errors.push({ row: i + 2, message: 'Missing student_number' })
        return
      }
      state.rosterStudents.push({
        student_id: nextId('rosterStudent'),
        offering_id: Number(params.id),
        anonymous_id: `STU-${nextId('rosterStudent').toString(16).padStart(24, '0')}`,
        student_number: studentNumber,
        first_name: row.first_name || '',
        last_name: row.last_name || '',
        email: row.email || '',
      })
      added += 1
    })

    return { data: { added, errors } }
  })
}
