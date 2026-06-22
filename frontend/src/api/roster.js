import client from './client'

export function fetchRoster(offeringId) {
  return client.get(`/offerings/${offeringId}/roster`).then((res) => res.data)
}

export function addRosterStudent(offeringId, payload) {
  return client.post(`/offerings/${offeringId}/roster`, payload).then((res) => res.data)
}

export function removeRosterStudent(offeringId, studentId) {
  return client.delete(`/offerings/${offeringId}/roster/${studentId}`)
}

export function importRosterCsv(offeringId, file) {
  const form = new FormData()
  form.append('file', file)
  return client
    .post(`/offerings/${offeringId}/roster/import`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    .then((res) => res.data)
}
