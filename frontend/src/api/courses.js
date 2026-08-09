import client from './client'

export function fetchCourses() {
  return client.get('/courses')
}

export function fetchCourse(courseId) {
  return client.get(`/courses/${courseId}`)
}

export function createCourse(data) {
  return client.post('/courses', data)
}

export function updateCourse(courseId, data) {
  return client.patch(`/courses/${courseId}`, data)
}

export function archiveCourse(courseId) {
  return client.patch(`/courses/${courseId}/archive`)
}

export function unarchiveCourse(courseId) {
  return client.patch(`/courses/${courseId}/unarchive`)
}

export function fetchCourseOfferings(courseId) {
  return client.get(`/courses/${courseId}/offerings`)
}

export function fetchCourseOfferingsBulk(courseIds) {
  return client.get('/courses/offerings/bulk', {
    params: { course_ids: courseIds.join(',') },
  })
}

export function fetchNextCourseOfferingSection(courseId, term, year) {
  return client.get(`/courses/${courseId}/offerings/next-section`, {
    params: { term, year },
  })
}

export function fetchTermTemplates(year) {
  return client.get('/courses/term-templates', { params: { year } })
}

export function createCourseOffering(courseId, data) {
  return client.post(`/courses/${courseId}/offerings`, data)
}

export function archiveCourseOffering(courseId, offeringId) {
  return client.patch(`/courses/${courseId}/offerings/${offeringId}/archive`)
}

export function unarchiveCourseOffering(courseId, offeringId) {
  return client.patch(`/courses/${courseId}/offerings/${offeringId}/unarchive`)
}

export function updateCourseOffering(courseId, offeringId, data) {
  return client.patch(`/courses/${courseId}/offerings/${offeringId}`, data)
}

export function fetchCourseMembers(courseId) {
  return client.get(`/courses/${courseId}/members`)
}

export function fetchCourseMemberHistory(courseId, params = {}) {
  return client.get(`/courses/${courseId}/members/history`, { params })
}

export function addCourseMember(courseId, email) {
  return client.post(`/courses/${courseId}/members`, { email })
}

export function fetchCollaboratorCandidates(courseId, q = '') {
  return client.get(`/courses/${courseId}/collaborator-candidates`, {
    params: q ? { q } : {},
  })
}

export function inviteCollaboratorsBatch(courseId, data) {
  return client.post(`/courses/${courseId}/collaborator-invites`, data)
}

export function inviteInstructorCollaborator(courseId, data) {
  return client.post(`/courses/${courseId}/instructor-invites`, data)
}

export function inviteTeachingAssistant(courseId, data) {
  return client.post(`/courses/${courseId}/ta-invites`, data)
}

export function fetchTaAssignments(courseId, taUserId) {
  return client.get(`/courses/${courseId}/tas/${taUserId}/assignments`)
}

export function replaceTaAssignments(courseId, taUserId, assignments) {
  return client.put(`/courses/${courseId}/tas/${taUserId}/assignments`, { assignments })
}

export function removeCourseMember(courseId, userId) {
  return client.delete(`/courses/${courseId}/members/${userId}`)
}
