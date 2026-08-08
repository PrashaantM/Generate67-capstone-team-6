import client from './client'

const STRATEGY_LABELS = {
  both: 'Questions and answers',
  questions: 'Questions only',
  answers: 'Answers only',
}

export function formatVariantDisplayLabel(variant) {
  if (variant?.version_number != null) {
    return `V${variant.version_number}`
  }
  return `Variant ${variant.variant_label}`
}

export function formatVariantStrategyLabel(strategy) {
  if (!strategy) return '—'
  return STRATEGY_LABELS[strategy] || strategy
}

export function formatVariantStatusLabel(status) {
  if (!status) return '—'
  return status.charAt(0).toUpperCase() + status.slice(1)
}

export function fetchVariants(examId, generationId = null) {
  const params = generationId ? { generation_id: generationId } : {}
  return client.get(`/exams/${examId}/variants`, { params }).then((res) => res.data)
}

// Enqueues variant generation and returns the queued job immediately
// ({ job_id, status: 'queued' }) — the worker does the actual generation
// asynchronously. Poll fetchVariantGenerationJob for the result.
export function generateVariants(examId, payload) {
  return client.post(`/exams/${examId}/generate-variants`, payload).then((res) => res.data)
}

// Polls the status/result of a job returned by generateVariants. `result`
// is populated (with the same shape generateVariants used to return
// directly) once status is 'completed'; `error_message` is populated once
// status is 'failed'.
export function fetchVariantGenerationJob(examId, jobId, { signal } = {}) {
  return client
    .get(`/exams/${examId}/generate-variants/jobs/${jobId}`, { signal })
    .then((res) => res.data)
}

export function fetchVariantDetail(examId, variantId) {
  return client.get(`/exams/${examId}/variants/${variantId}`).then((res) => res.data)
}

export function fetchVariantAnswerKey(examId, variantId) {
  return client.get(`/exams/${examId}/variants/${variantId}/answer-key`).then((res) => res.data)
}
