import client from './client'


export function fetchQuestionBanks(courseId, filters = {}) {
  return client.get(`/banks/${courseId}`, { params: filters })
}

export function createQuestionBank(questionBankCreate){
  return client.post(`/banks`, questionBankCreate)
}

export function updateBankStatus(bankId, courseId, status) {
  return client.patch(`/banks/${bankId}/archive?course_id=${courseId}`, { status })
}

export function deleteQuestionBank(bankId, courseId) {
  return client.delete(`/banks/${bankId}?course_id=${courseId}`)
}