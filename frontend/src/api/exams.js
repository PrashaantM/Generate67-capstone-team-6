import client from './client'

export function fetchExam(examId) {
  return client.get(`/exams/${examId}`).then((res) => res.data)
}
