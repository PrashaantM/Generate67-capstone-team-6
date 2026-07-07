import client from './client'

export function fetchVariantAssignments(examId) {
  return client.get(`/exams/${examId}/variant-assignments`).then((res) => res.data)
}

export function upsertVariantAssignment(examId, studentId, payload) {
  return client.put(`/exams/${examId}/variant-assignments/${studentId}`, payload).then((res) => res.data)
}

export function deleteVariantAssignment(examId, studentId) {
  return client.delete(`/exams/${examId}/variant-assignments/${studentId}`)
}
