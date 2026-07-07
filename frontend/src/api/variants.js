import client from './client'

export function fetchVariants(examId) {
  return client.get(`/exams/${examId}/variants`).then((res) => res.data)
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
