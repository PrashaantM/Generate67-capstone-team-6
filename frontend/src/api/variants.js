import client from './client'

export function formatVariantDisplayLabel(variant) {
  if (variant?.version_number != null) {
    return `V${variant.version_number}`
  }
  return `Variant ${variant.variant_label}`
}

export function fetchVariants(examId, generationId = null) {
  const params = generationId ? { generation_id: generationId } : {}
  return client.get(`/exams/${examId}/variants`, { params }).then((res) => res.data)
}

export function generateVariants(examId, payload) {
  return client.post(`/exams/${examId}/generate-variants`, payload).then((res) => res.data)
}

export function fetchVariantDetail(examId, variantId) {
  return client.get(`/exams/${examId}/variants/${variantId}`).then((res) => res.data)
}

export function fetchVariantAnswerKey(examId, variantId) {
  return client.get(`/exams/${examId}/variants/${variantId}/answer-key`).then((res) => res.data)
}
