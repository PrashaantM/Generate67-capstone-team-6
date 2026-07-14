import client from './client'

export function fetchExam(examId) {
  return client.get(`/exams/${examId}`).then((res) => res.data)
}

export function finalizeExam(examId) {
  return client.patch(`/exams/${examId}`, { status: 'finalized' }).then((res) => res.data)
}
