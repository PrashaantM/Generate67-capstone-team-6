import client from './client'

export function fetchCourses() {
  return client.get('/courses')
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

export function fetchCourse(courseId) {
  return client.get(`/courses/${courseId}`)
}
export function fetchCourseOfferings(courseId) {
  return client.get(`/courses/${courseId}/offerings`)
}
