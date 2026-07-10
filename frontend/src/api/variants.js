import client from './client'

export function fetchVariants(examId, generationId = null) {
  const params = generationId ? { generation_id: generationId } : {}
  return client.get(`/exams/${examId}/variants`, { params }).then((res) => res.data)
}

export function generateVariants(examId, payload) {
  return client.post(`/exams/${examId}/generate-variants`, payload).then((res) => res.data)
}

export function regenerateVariants(examId, payload) {
  return client.patch(`/exams/${examId}/variants`, payload).then((res) => res.data)
}

export function fetchVariantDetail(examId, variantId) {
  return client.get(`/exams/${examId}/variants/${variantId}`).then((res) => res.data)
}

export function fetchVariantAnswerKey(examId, variantId) {
  return client.get(`/exams/${examId}/variants/${variantId}/answer-key`).then((res) => res.data)
}

// Issue #4, Sub-task 4.4: Generation History API Functions

export function fetchGenerationHistory(examId) {
  return client.get(`/exams/${examId}/variant-generations`).then((res) => res.data)
}

export function activateGeneration(examId, generationId, notes = null) {
  const payload = { notes }
  return client.post(`/exams/${examId}/variant-generations/${generationId}/activate`, payload).then((res) => res.data)
}

export function deleteGeneration(examId, generationId) {
  return client.delete(`/exams/${examId}/variant-generations/${generationId}`).then((res) => res.data)
}
