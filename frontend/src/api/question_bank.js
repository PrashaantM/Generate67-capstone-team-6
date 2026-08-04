import client from './client'


export function fetchQuestionBanks(courseId, filters = {}) {
  return client.get(`/banks/${courseId}`, { params: filters })
}

export function fetchQuestionBank(bankId) {
  return client.get(`/banks/detail/${bankId}`)
}

export function createQuestionBank(questionBankCreate){
  return client.post(`/banks`, questionBankCreate)
}

export function updateBankStatus(bankId, courseId, status) {
  return client.patch(`/banks/${bankId}/status?course_id=${courseId}`, { status })
}

export function deleteQuestionBank(bankId, courseId) {
  return client.delete(`/banks/${bankId}?course_id=${courseId}`)
}

export function updateQuestionBank(bankId, courseId, data) {
  return client.patch(`/banks/${bankId}?course_id=${courseId}`, data)
}

export function duplicateQuestionBank(bankId, { targetCourseId, targetOfferingId, newName }) {
  return client.post(`/banks/${bankId}/duplicate`, {
    target_course_id: targetCourseId,
    target_offering_id: targetOfferingId || null,
    new_name: newName || null,
  })
}

export function fetchBankShares(bankId) {
  return client.get(`/banks/${bankId}/shares`)
}

export function addBankShare(bankId, email, permission, canManageShares = false) {
  return client.post(`/banks/${bankId}/shares`, {
    email,
    permission,
    can_manage_shares: canManageShares,
  })
}

export function updateBankShare(bankId, userId, permission, canManageShares = null) {
  const payload = { permission }
  if (canManageShares !== null) payload.can_manage_shares = canManageShares
  return client.patch(`/banks/${bankId}/shares/${userId}`, payload)
}

export function removeBankShare(bankId, userId) {
  return client.delete(`/banks/${bankId}/shares/${userId}`)
}

export function fetchSharedWithMe() {
  return client.get('/banks/shared-with-me')
}

export function fetchBankHistory(bankId, courseId, { limit, offset } = {}) {
  return client.get(`/banks/${bankId}/history`, {
    params: { course_id: courseId, limit, offset },
  })
}

export function fetchOfferingBanks(offeringId, filters = {}) {
  return client.get(`/offerings/${offeringId}/banks`, { params: filters }).then((res) => res.data)
}

export function assignBankToOffering(offeringId, bankId) {
  return client.post(`/offerings/${offeringId}/banks`, { bank_id: bankId }).then((res) => res.data)
}

export function removeBankFromOffering(offeringId, bankId) {
  return client.delete(`/offerings/${offeringId}/banks/${bankId}`)
}

export function importQuestionBank(file, { courseId, bankName, difficulties, offeringId, format }) {
  const form = new FormData()
  form.append('file', file)
  form.append('course_id', courseId)
  form.append('bank_name', bankName)
  form.append('difficulties', JSON.stringify(difficulties))
  if (offeringId) form.append('offering_id', offeringId)
  // Only sent when the client couldn't auto-detect the format and the user
  // picked one manually -- otherwise the server detects it itself.
  if (format) form.append('format', format)
  return client.post('/banks/import', form).then((res) => res.data)
}