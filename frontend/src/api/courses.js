// This file is created for implementing Question Bank UI
import client from './client'

export function fetchCourses() {
  return client.get('/courses')
}

export function createCourse(data) {
  return client.post('/courses', data)
}
