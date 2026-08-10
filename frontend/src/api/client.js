import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const client = axios.create({
  baseURL: `${API_URL}/api/v1`,
})

let _onUnauthorized = null
let _onLegalNoticeRequired = null

export function setUnauthorizedHandler(handler) {
  _onUnauthorized = handler
}

export function setLegalNoticeRequiredHandler(handler) {
  _onLegalNoticeRequired = handler
}

const LEGAL_NOTICE_REQUIRED_DETAIL =
  'Legal & Privacy Notice acceptance required'

// The exam endpoints answer 409 for several unrelated conflicts (an archived
// course, a locked exam), so the status alone cannot tell us the title is at
// fault — only this detail can. It is pinned by backend/tests/test_exams.py,
// which asserts the literal string, so rewording it there fails loudly rather
// than silently sending the message back to the page-level banner.
const DUPLICATE_EXAM_TITLE_DETAIL =
  'An exam with this title already exists for this Course Offering'

export function isDuplicateExamTitleError(error) {
  return error?.response?.data?.detail === DUPLICATE_EXAM_TITLE_DETAIL
}

export function getBackendErrorMessage(error, fallback = 'Something went wrong.') {
  const detail = error?.response?.data?.detail

  if (typeof detail === 'string') {
    if (detail.trim().toLowerCase() === 'not found') {
      return fallback
    }
    return detail
  }

  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === 'string') {
          return item
        }

        if (typeof item?.msg === 'string') {
          return item.msg
        }

        if (typeof item?.message === 'string') {
          return item.message
        }

        return null
      })
      .filter(Boolean)
      .join('\n')
  }

  if (typeof detail?.message === 'string') {
    return detail.message
  }

  if (typeof error?.response?.data?.message === 'string') {
    return error.response.data.message
  }

  if (error?.isAxiosError && !error.response) {
    return 'Unable to reach the server. Check your connection and try again.'
  }

  return fallback
}

export function getBackendValidationSummary(error) {
  const detail = error?.response?.data?.detail
  if (detail && typeof detail === 'object' && detail.validation_summary) {
    return detail.validation_summary
  }
  return null
}

// "Remember me" persists the session in localStorage instead of the default
// sessionStorage — check both so a remembered session still authenticates
// requests. Order must match AuthContext's readStored: sessionStorage first,
// because localStorage is shared across tabs. Reading localStorage first meant
// a tab logged in as B (sessionStorage) sent every request as the remembered
// account A from another tab — the UI showing one user while the API answered
// as another, up to and including recording A's legal notice acceptance.
function getStoredToken() {
  return sessionStorage.getItem('token') ?? localStorage.getItem('token')
}

client.interceptors.request.use((config) => {
  const token = getStoredToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

client.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && _onUnauthorized && getStoredToken()) {
      _onUnauthorized()
    }
    if (
      error.response?.status === 403 &&
      error.response?.data?.detail === LEGAL_NOTICE_REQUIRED_DETAIL &&
      _onLegalNoticeRequired &&
      getStoredToken() &&
      !error.config?.url?.includes('/auth/legal-notice/accept')
    ) {
      _onLegalNoticeRequired()
    }
    return Promise.reject(error)
  }
)

export function fetchQuestions (bankId, statusFilter = 'active') {
  return client.get(`/banks/${bankId}/questions`, {
    params: { status: statusFilter }
  })
}

export function createQuestion (bankId, payload) {
  return client.post(`/banks/${bankId}/questions`, payload)
}

export function updateQuestion (bankId, questionId, payload) {
  return client.patch(
    `/banks/${bankId}/questions/${questionId}`,
    payload
  )
}

export function archiveQuestion (bankId, questionId) {
  return client.delete(`/banks/${bankId}/questions/${questionId}`)
}

export function fetchAvailableExamQuestions (examId) {
  return client.get(`/exams/${examId}/available-questions`)
}

export function fetchExamQuestions (examId) {
  return client.get(`/exams/${examId}/questions`)
}

export function bulkAttachExamQuestions (examId, payload) {
  return client.post(`/exams/${examId}/questions/bulk`, payload)
}

export function updateExamQuestion (examId, examQuestionId, payload) {
  return client.patch(`/exams/${examId}/questions/${examQuestionId}`, payload)
}

export function deleteExamQuestion (examId, examQuestionId) {
  return client.delete(`/exams/${examId}/questions/${examQuestionId}`)
}

export function reorderExamQuestions (examId, payload) {
  return client.patch(`/exams/${examId}/questions/reorder`, payload)
}

export function importQuestionsCsv (bankId, file, { difficulties, format, skipPositions } = {}) {
  const form = new FormData()
  form.append('file', file)
  // Only relevant for non-CSV formats (AIKEN/Blackboard/Respondus/RTF/DOCX),
  // which carry no in-file difficulty -- a plain CSV upload sends neither,
  // so the request shape is unchanged from before these existed.
  if (difficulties) form.append('difficulties', JSON.stringify(difficulties))
  if (format) form.append('format', format)
  // 1-based positions in the file the user chose not to import. The server
  // re-parses the file, so this is the only way its preview choices carry
  // over -- see parse_skip_positions_field.
  if (skipPositions?.length) form.append('skip_positions', JSON.stringify(skipPositions))
  return client
    .post(`/banks/${bankId}/questions/import`, form)
    .then((res) => res.data)
}

// --- QUESTION LABEL API ---

export function fetchCourseLabels (courseId) {
  return client
    .get(`/courses/${courseId}/labels`)
    .then((res) => res.data)
}

export function createQuestionLabel (courseId, payload) {
  return client
    .post(`/courses/${courseId}/labels`, payload)
    .then((res) => res.data)
}

export function updateQuestionLabel (labelId, payload) {
  return client
    .patch(`/labels/${labelId}`, payload)
    .then((res) => res.data)
}

export function deleteQuestionLabel (labelId) {
  return client
    .delete(`/labels/${labelId}`)
    .then((res) => res.data)
}

// bankId is required: a question can be linked to more than one bank (in
// different courses), so the backend resolves course context/access from
// the specific bank_id the request came through, not an arbitrary one.
export function fetchQuestionLabels (bankId, questionId) {
  return client
    .get(`/banks/${bankId}/questions/${questionId}/labels`)
    .then((res) => res.data)
}

export function assignQuestionLabel (bankId, questionId, labelId) {
  return client
    .post(`/banks/${bankId}/questions/${questionId}/labels`, { label_id: labelId })
    .then((res) => res.data)
}

// Assigns multiple labels to one question. There is no bulk-assign backend
// endpoint yet, so this issues one request per label; a partial failure
// still leaves the labels that succeeded assigned.
export function assignQuestionLabels (bankId, questionId, labelIds) {
  return labelIds.reduce(
    (chain, labelId) => chain.then(() => assignQuestionLabel(bankId, questionId, labelId)),
    Promise.resolve()
  )
}

export function removeQuestionLabel (bankId, questionId, labelId) {
  return client
    .delete(`/banks/${bankId}/questions/${questionId}/labels/${labelId}`)
    .then((res) => res.data)
}

export function fetchQuestionLabelHistory (bankId, questionId) {
  return client
    .get(`/banks/${bankId}/questions/${questionId}/labels/history`)
    .then((res) => res.data)
}

export function fetchQuestionExamUsage (bankId, questionId) {
  return client
    .get(`/banks/${bankId}/questions/${questionId}/exam-usage`)
    .then((res) => res.data)
}

export default client



// --- EXAM MANAGEMENT API ---
export async function fetchExams(filters = null) {
  const params = typeof filters === 'string'
    ? { status: filters }
    : Object.fromEntries(
        Object.entries(filters || {}).filter(
          ([, value]) => value !== null && value !== undefined && value !== ''
        )
      )

  return client.get('/exams', { params })
}

export function fetchExamById (examId) {
  return client.get(`/exams/${examId}`)
}

export function createExam (payload) {
  return client.post('/exams', payload)
}

export function updateExam (examId, payload) {
  return client.patch(`/exams/${examId}`, payload)
}

export function deleteExam (examId) {
  return client.delete(`/exams/${examId}`)
}

export function duplicateExam (examId, options = {}) {
  return client.post(`/exams/${examId}/duplicate`, options)
}

export function unarchiveExam (examId) {
  return client.post(`/exams/${examId}/unarchive`)
}

export function fetchVariants (examId) {
  return client.get(`/exams/${examId}/variants`)
}

export function fetchUpcomingExams () {
  return client.get('/instructor/exams/upcoming')
}

function mimeTypeForExportFormat (format) {
  return format === 'pdf'
    ? 'application/pdf'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}

export async function downloadExport (examId, variantId, format) {
  const response = await client.get(
    `/exports/${examId}/variants/${variantId}/${format}`,
    { responseType: 'blob' }
  )
  triggerBlobDownload(
    response.data,
    mimeTypeForExportFormat(format),
    `exam_${examId}_variant_${variantId}_instructor_key.${format}`
  )
}

// Downloads the original (unshuffled) exam -- no variant involved -- as an
// instructor copy with the answer key included, same file shape as
// downloadExport but sourced from the exam's own attached questions.
export async function downloadOriginalExport (examId, format) {
  const response = await client.get(
    `/exports/${examId}/original/${format}`,
    { responseType: 'blob' }
  )
  triggerBlobDownload(
    response.data,
    mimeTypeForExportFormat(format),
    `exam_${examId}_original_instructor_key.${format}`
  )
}

const QUESTION_BANK_EXPORT_MIME_TYPES = {
  txt: 'text/plain',
  rtf: 'application/rtf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  csv: 'text/csv',
  pdf: 'application/pdf',
}

function filenameFromContentDisposition (contentDisposition, fallback) {
  const match = /filename="?([^"]+)"?/.exec(contentDisposition || '')
  return match ? match[1] : fallback
}

function triggerBlobDownload (data, mimeType, filename) {
  const url = URL.createObjectURL(new Blob([data], { type: mimeType }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export async function downloadQuestionBankExport (bankId, { format, status, extension }) {
  const response = await client.get(
    `/banks/${bankId}/export`,
    { params: { format, status, extension }, responseType: 'blob' }
  )
  const mimeType = QUESTION_BANK_EXPORT_MIME_TYPES[extension] || 'application/octet-stream'
  const filename = filenameFromContentDisposition(
    response.headers['content-disposition'],
    `question_bank_${bankId}_${format}.${extension}`
  )
  triggerBlobDownload(response.data, mimeType, filename)
}

export async function downloadQuestionBankExportBulk (courseId, bankIds, { format, status, extension }) {
  const params = { bank_ids: bankIds.join(','), format, status, extension }
  if (courseId != null) params.course_id = courseId

  const response = await client.get(
    '/banks/exports/bulk',
    { params, responseType: 'blob' }
  )
  const filename = filenameFromContentDisposition(
    response.headers['content-disposition'],
    `question_banks_${format}.zip`
  )
  triggerBlobDownload(response.data, 'application/zip', filename)
}

export function fetchExamConstructionConfig(examId) {
  return client.get(`/exams/${examId}/construction-config`)
}

export function saveExamConstructionConfig(examId, payload) {
  return client.put(`/exams/${examId}/construction-config`, payload)
}

export function fetchExamQuestionPools(examId) {
  return client.get(`/exams/${examId}/question-pools`)
}

export function linkExamQuestionPool(examId, payload) {
  return client.post(`/exams/${examId}/question-pools`, payload)
}

export function unlinkExamQuestionPool(examId, poolId, confirmMandatoryExclusion = false) {
  return client.delete(`/exams/${examId}/question-pools/${poolId}`, {
    params: confirmMandatoryExclusion ? { confirm_mandatory_exclusion: true } : undefined,
  })
}

export function fetchPoolAvailability(examId) {
  return client.get(`/exams/${examId}/pool-availability`)
}

export function previewExamSelection(examId, payload = {}) {
  return client.post(`/exams/${examId}/preview-selection`, payload)
}

export function autoGenerateExamQuestions(examId, payload = {}) {
  return client.post(`/exams/${examId}/auto-generate`, payload)
}

export function patchExamConstructionConfig(examId, payload) {
  return client.patch(`/exams/${examId}/construction-config`, payload)
}

export function fetchReconciliationPreview(examId, payload) {
  return client.post(`/exams/${examId}/questions/reconcile-preview`, payload)
}

export function applyReconciliation(examId, payload) {
  return client.post(`/exams/${examId}/questions/reconcile-apply`, payload)
}

export function generateExamRandomizationSeed(examId) {
  return client.post(`/exams/${examId}/construction-config/random-seed`)
}

export function fetchExamParameterHistory(examId) {
  return client.get(`/exams/${examId}/parameter-history`)
}

export function fetchExamPresets() {
  return client.get('/exam-presets')
}

export function createExamPreset(payload) {
  return client.post('/exam-presets', payload)
}

export function deleteExamPreset(presetId) {
  return client.delete(`/exam-presets/${presetId}`)
}

export function applyExamPreset(examId, presetId) {
  return client.post(`/exams/${examId}/apply-preset/${presetId}`)
}
