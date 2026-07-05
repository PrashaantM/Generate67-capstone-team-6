import client from './client'


export function fetchQuestionBanks(courseId, filters = {}) {
  return client.get(`/banks/${courseId}`, { params: filters })
}

export function createQuestionBank(questionBankCreate){
  return client.post(`/banks`, questionBankCreate)
}