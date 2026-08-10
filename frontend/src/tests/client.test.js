import { it, expect, beforeEach, vi } from 'vitest'
import client, {
  getBackendErrorMessage,
  isDuplicateExamTitleError,
  setLegalNoticeRequiredHandler,
  setUnauthorizedHandler,
} from '../api/client'

// Access the interceptor handlers registered when client.js was first imported
const reqHandler  = client.interceptors.request.handlers[0].fulfilled
const resSuccess  = client.interceptors.response.handlers[0].fulfilled
const resError    = client.interceptors.response.handlers[0].rejected

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  setUnauthorizedHandler(null)
  setLegalNoticeRequiredHandler(null)
})

// --- request interceptor ---
it('authorization header attached when token exists in sessionStorage', () => {
  sessionStorage.setItem('token', 'my-token')
  const result = reqHandler({ headers: {} })
  expect(result.headers.Authorization).toBe('Bearer my-token')
})

// "Remember me" persists the session in localStorage instead — the request
// interceptor must check both storages, or every API call after a
// remembered login silently goes out with no Authorization header.
it('authorization header attached when token exists in localStorage (remember me)', () => {
  localStorage.setItem('token', 'remembered-token')
  const result = reqHandler({ headers: {} })
  expect(result.headers.Authorization).toBe('Bearer remembered-token')
})

// localStorage is shared by every tab, sessionStorage is per-tab. When both
// hold a token they belong to different accounts, and the tab's own session is
// the one the UI is rendering — so it has to be the one the API answers as.
// Must stay in step with AuthContext's readStored.
it('this tab\'s session token wins over another tab\'s remembered token', () => {
  localStorage.setItem('token', 'other-tab-remembered-token')
  sessionStorage.setItem('token', 'this-tab-token')
  const result = reqHandler({ headers: {} })
  expect(result.headers.Authorization).toBe('Bearer this-tab-token')
})

it('authorization header not attached when token absent', () => {
  const result = reqHandler({ headers: {} })
  expect(result.headers.Authorization).toBeUndefined()
})

// --- response interceptor: success ---
it('200 responses handled correctly', async () => {
  const response = { status: 200, data: { ok: true } }
  expect(await resSuccess(response)).toEqual(response)
})

// --- response interceptor: 401 ---
it('401 responses trigger logout', async () => {
  const handler = vi.fn()
  sessionStorage.setItem('token', 'my-token')
  setUnauthorizedHandler(handler)

  await expect(
    resError({ response: { status: 401 } })
  ).rejects.toBeDefined()

  expect(handler).toHaveBeenCalledOnce()
})

it('401 responses trigger logout for a remembered (localStorage) session', async () => {
  const handler = vi.fn()
  localStorage.setItem('token', 'remembered-token')
  setUnauthorizedHandler(handler)

  await expect(
    resError({ response: { status: 401 } })
  ).rejects.toBeDefined()

  expect(handler).toHaveBeenCalledOnce()
})

it('logout redirects correctly', async () => {
  let redirectTo = null
  sessionStorage.setItem('token', 'my-token')
  setUnauthorizedHandler(() => {
    redirectTo = '/login'
  })

  await expect(
    resError({ response: { status: 401 } })
  ).rejects.toBeDefined()

  expect(redirectTo).toBe('/login')
})

it('403 legal-notice responses trigger the accept redirect handler', async () => {
  const handler = vi.fn()
  sessionStorage.setItem('token', 'my-token')
  setLegalNoticeRequiredHandler(handler)

  await expect(
    resError({
      response: {
        status: 403,
        data: { detail: 'Legal & Privacy Notice acceptance required' },
      },
      config: { url: '/exams' },
    })
  ).rejects.toBeDefined()

  expect(handler).toHaveBeenCalledOnce()
})

it('403 legal-notice responses do not redirect the accept endpoint itself', async () => {
  const handler = vi.fn()
  sessionStorage.setItem('token', 'my-token')
  setLegalNoticeRequiredHandler(handler)

  await expect(
    resError({
      response: {
        status: 403,
        data: { detail: 'Legal & Privacy Notice acceptance required' },
      },
      config: { url: '/auth/legal-notice/accept' },
    })
  ).rejects.toBeDefined()

  expect(handler).not.toHaveBeenCalled()
})

// --- response interceptor: errors ---
it('network errors handled gracefully', async () => {
  await expect(resError(new Error('Network Error'))).rejects.toThrow('Network Error')
})

it('server errors propagated correctly', async () => {
  const err = { response: { status: 500, data: 'Internal Server Error' } }
  await expect(resError(err)).rejects.toEqual(err)
})

it('uses the fallback for a generic not found backend detail', () => {
  const error = {
    response: {
      status: 404,
      data: { detail: ' Not Found ' },
    },
  }

  expect(getBackendErrorMessage(error, 'Unable to load the requested item.'))
    .toBe('Unable to load the requested item.')
})

// The exam endpoints answer 409 for archived courses and locked exams too, so
// only the detail can single out the one conflict that belongs on the title
// field. A reworded backend message must not quietly demote it back to the
// page-level banner — backend/tests/test_exams.py pins the same string.
it('recognises the duplicate exam title conflict by its detail', () => {
  const error = {
    response: {
      status: 409,
      data: { detail: 'An exam with this title already exists for this Course Offering' },
    },
  }

  expect(isDuplicateExamTitleError(error)).toBe(true)
})

it('leaves the other exam conflicts to the page-level banner', () => {
  const archived = {
    response: { status: 409, data: { detail: 'Archived course offerings cannot be modified' } },
  }

  expect(isDuplicateExamTitleError(archived)).toBe(false)
  expect(isDuplicateExamTitleError({})).toBe(false)
  expect(isDuplicateExamTitleError(undefined)).toBe(false)
})

// --- exam builder API helpers ---

it('fetchAvailableExamQuestions calls the exam available questions endpoint', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({ data: [] })

  return import('../api/client').then(({ fetchAvailableExamQuestions }) => {
    fetchAvailableExamQuestions(5)
    expect(spy).toHaveBeenCalledWith('/exams/5/available-questions')
    spy.mockRestore()
  })
})

it('fetchExamQuestions calls the attached exam questions endpoint', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({ data: [] })

  return import('../api/client').then(({ fetchExamQuestions }) => {
    fetchExamQuestions(5)
    expect(spy).toHaveBeenCalledWith('/exams/5/questions')
    spy.mockRestore()
  })
})

it('bulkAttachExamQuestions posts to the bulk attach endpoint', () => {
  const spy = vi.spyOn(client, 'post').mockResolvedValueOnce({ data: [] })
  const payload = {
    questions: [
      {
        question_id: 12,
        question_number: 1,
        marks: 2,
      },
    ],
  }

  return import('../api/client').then(({ bulkAttachExamQuestions }) => {
    bulkAttachExamQuestions(5, payload)
    expect(spy).toHaveBeenCalledWith('/exams/5/questions/bulk', payload)
    spy.mockRestore()
  })
})

it('updateExamQuestion patches an attached exam question', () => {
  const spy = vi.spyOn(client, 'patch').mockResolvedValueOnce({ data: {} })
  const payload = { marks: 4 }

  return import('../api/client').then(({ updateExamQuestion }) => {
    updateExamQuestion(5, 10, payload)
    expect(spy).toHaveBeenCalledWith('/exams/5/questions/10', payload)
    spy.mockRestore()
  })
})

it('reorderExamQuestions patches the reorder endpoint', () => {
  const spy = vi.spyOn(client, 'patch').mockResolvedValueOnce({ data: [] })
  const payload = {
    questions: [
      {
        exam_question_id: 10,
        question_number: 2,
      },
    ],
  }

  return import('../api/client').then(({ reorderExamQuestions }) => {
    reorderExamQuestions(5, payload)
    expect(spy).toHaveBeenCalledWith('/exams/5/questions/reorder', payload)
    spy.mockRestore()
  })
})


it('fetchExams sends connected workflow filters', async () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({ data: [] })
  const { fetchExams } = await import('../api/client')

  await fetchExams({
    status: 'ready',
    course_id: 7,
    offering_id: 9,
    limit: 25,
    offset: 50,
  })

  expect(spy).toHaveBeenCalledWith('/exams', {
    params: {
      status: 'ready',
      course_id: 7,
      offering_id: 9,
      limit: 25,
      offset: 50,
    },
  })

  spy.mockRestore()
})

it('fetchExams keeps legacy string status support', async () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({ data: [] })
  const { fetchExams } = await import('../api/client')

  await fetchExams('archived')

  expect(spy).toHaveBeenCalledWith('/exams', {
    params: { status: 'archived' },
  })

  spy.mockRestore()
})

it('fetchExams calls the exam list endpoint', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({ data: [] })

  return import('../api/client').then(({ fetchExams }) => {
    fetchExams()
    expect(spy).toHaveBeenCalledWith('/exams', { params: {} })
    spy.mockRestore()
  })
})

it('createExam posts to the exam create endpoint', () => {
  const spy = vi.spyOn(client, 'post').mockResolvedValueOnce({ data: {} })
  const payload = { offering_id: 3, exam_title: 'New Draft Exam' }

  return import('../api/client').then(({ createExam }) => {
    createExam(payload)
    expect(spy).toHaveBeenCalledWith('/exams', payload)
    spy.mockRestore()
  })
})

it('updateExam patches an exam', () => {
  const spy = vi.spyOn(client, 'patch').mockResolvedValueOnce({ data: {} })

  return import('../api/client').then(({ updateExam }) => {
    updateExam(5, { status: 'archived' })
    expect(spy).toHaveBeenCalledWith('/exams/5', { status: 'archived' })
    spy.mockRestore()
  })
})


it('deleteExamQuestion deletes an attached exam question', () => {
  const spy = vi.spyOn(client, 'delete').mockResolvedValueOnce({ data: null })

  return import('../api/client').then(({ deleteExamQuestion }) => {
    deleteExamQuestion(5, 10)
    expect(spy).toHaveBeenCalledWith('/exams/5/questions/10')
    spy.mockRestore()
  })
})

// --- export API helpers ---

it('fetchVariants calls the variant list endpoint', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({ data: [] })

  return import('../api/client').then(({ fetchVariants }) => {
    fetchVariants(7)
    expect(spy).toHaveBeenCalledWith('/exams/7/variants')
    spy.mockRestore()
  })
})

it('downloadExport calls the pdf endpoint with blob responseType', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({
    data: new Blob(['%PDF'], { type: 'application/pdf' }),
  })

  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn(),
  })

  const a = { href: '', download: '', click: vi.fn() }
  vi.spyOn(document, 'createElement').mockReturnValueOnce(a)

  return import('../api/client').then(async ({ downloadExport }) => {
    await downloadExport(10, 1, 'pdf')
    expect(spy).toHaveBeenCalledWith(
      '/exports/10/variants/1/pdf',
      { responseType: 'blob' }
    )
    expect(a.download).toBe('exam_10_variant_1_instructor_key.pdf')
    expect(a.click).toHaveBeenCalled()
    spy.mockRestore()
  })
})

it('downloadExport calls the docx endpoint with blob responseType', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({
    data: new Blob(['PK'], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
  })

  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn(),
  })

  const a = { href: '', download: '', click: vi.fn() }
  vi.spyOn(document, 'createElement').mockReturnValueOnce(a)

  return import('../api/client').then(async ({ downloadExport }) => {
    await downloadExport(10, 1, 'docx')
    expect(spy).toHaveBeenCalledWith(
      '/exports/10/variants/1/docx',
      { responseType: 'blob' }
    )
    expect(a.download).toBe('exam_10_variant_1_instructor_key.docx')
    expect(a.click).toHaveBeenCalled()
    spy.mockRestore()
  })
})

it('downloadQuestionBankExport uses the server-provided filename from Content-Disposition', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({
    data: new Blob(['1. Q?\nA. x\n*B. y'], { type: 'text/plain' }),
    headers: { 'content-disposition': 'attachment; filename="Demo QB_10_questions_RESPONDUS.rtf"' },
  })

  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn(),
  })

  const a = { href: '', download: '', click: vi.fn() }
  vi.spyOn(document, 'createElement').mockReturnValueOnce(a)

  return import('../api/client').then(async ({ downloadQuestionBankExport }) => {
    await downloadQuestionBankExport(471, { format: 'respondus', status: 'all', extension: 'rtf' })
    expect(spy).toHaveBeenCalledWith(
      '/banks/471/export',
      { params: { format: 'respondus', status: 'all', extension: 'rtf' }, responseType: 'blob' }
    )
    expect(a.download).toBe('Demo QB_10_questions_RESPONDUS.rtf')
    expect(a.click).toHaveBeenCalled()
    spy.mockRestore()
  })
})

it('downloadQuestionBankExport falls back to a generated filename when the header is missing', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({
    data: new Blob(['1. Q?\nA. x\n*B. y'], { type: 'text/plain' }),
    headers: {},
  })

  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn(),
  })

  const a = { href: '', download: '', click: vi.fn() }
  vi.spyOn(document, 'createElement').mockReturnValueOnce(a)

  return import('../api/client').then(async ({ downloadQuestionBankExport }) => {
    await downloadQuestionBankExport(471, { format: 'respondus', status: 'all', extension: 'rtf' })
    expect(a.download).toBe('question_bank_471_respondus.rtf')
    spy.mockRestore()
  })
})

it('downloadQuestionBankExportBulk calls the bulk export endpoint with comma-separated bank IDs', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({
    data: new Blob(['PK'], { type: 'application/zip' }),
    headers: { 'content-disposition': 'attachment; filename="Demo101_18_questions_AIKEN.zip"' },
  })

  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn(),
  })

  const a = { href: '', download: '', click: vi.fn() }
  vi.spyOn(document, 'createElement').mockReturnValueOnce(a)

  return import('../api/client').then(async ({ downloadQuestionBankExportBulk }) => {
    await downloadQuestionBankExportBulk(9, [5, 6, 7], { format: 'aiken', status: 'active', extension: 'txt' })
    expect(spy).toHaveBeenCalledWith(
      '/banks/exports/bulk',
      {
        params: { course_id: 9, bank_ids: '5,6,7', format: 'aiken', status: 'active', extension: 'txt' },
        responseType: 'blob',
      }
    )
    expect(a.download).toBe('Demo101_18_questions_AIKEN.zip')
    expect(a.click).toHaveBeenCalled()
    spy.mockRestore()
  })
})

it('downloadQuestionBankExportBulk omits course_id when none is given (all-courses export)', () => {
  const spy = vi.spyOn(client, 'get').mockResolvedValueOnce({
    data: new Blob(['PK'], { type: 'application/zip' }),
    headers: { 'content-disposition': 'attachment; filename="All_Courses_18_questions_AIKEN.zip"' },
  })

  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn(),
  })

  const a = { href: '', download: '', click: vi.fn() }
  vi.spyOn(document, 'createElement').mockReturnValueOnce(a)

  return import('../api/client').then(async ({ downloadQuestionBankExportBulk }) => {
    await downloadQuestionBankExportBulk(undefined, [5, 6, 7], { format: 'aiken', status: 'active', extension: 'txt' })
    expect(spy).toHaveBeenCalledWith(
      '/banks/exports/bulk',
      {
        params: { bank_ids: '5,6,7', format: 'aiken', status: 'active', extension: 'txt' },
        responseType: 'blob',
      }
    )
    spy.mockRestore()
  })
})
