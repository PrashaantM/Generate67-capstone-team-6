import client from './client'

export function fetchRoster(offeringId, { anonymize = false } = {}) {
  return client
    .get(`/offerings/${offeringId}/roster`, {
      params: anonymize ? { anonymize: true } : undefined,
    })
    .then((res) => res.data)
}

export function addRosterStudent(offeringId, payload) {
  return client.post(`/offerings/${offeringId}/roster`, payload).then((res) => res.data)
}

export function removeRosterStudent(offeringId, studentId) {
  return client.delete(`/offerings/${offeringId}/roster/${studentId}`)
}

export function updateRosterStudent(offeringId, studentId, payload) {
  return client.patch(`/offerings/${offeringId}/roster/${studentId}`, payload).then((res) => res.data)
}

export function importRosterCsv(offeringId, file) {
  const form = new FormData()
  form.append('file', file)
  return client.post(`/offerings/${offeringId}/roster/import`, form).then((res) => res.data)
}
