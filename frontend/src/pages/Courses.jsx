// This file is created for implementing Question Bank UI
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourses, createCourse, fetchCourseOfferings } from '../api/courses'

export default function Courses() {
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ course_name: '', course_code: '', course_description: '' })
  const [offeringsByCourse, setOfferingsByCourse] = useState({})
  const navigate = useNavigate()

  function loadOfferings(courseId) {
    if (offeringsByCourse[courseId]) return
    fetchCourseOfferings(courseId)
      .then(res => setOfferingsByCourse(prev => ({ ...prev, [courseId]: res.data })))
      .catch(() => setOfferingsByCourse(prev => ({ ...prev, [courseId]: [] })))
  }

  function offeringLabel(offering) {
    const parts = [offering.term, offering.year, offering.section].filter(Boolean)
    return parts.length ? parts.join(' ') : `Offering #${offering.offering_id}`
  }

  useEffect(() => {
    fetchCourses()
      .then(res => setCourses(res.data))
      .catch(() => setError('Failed to load courses'))
      .finally(() => setLoading(false))
  }, [])

  function handleSubmit(e) {
    e.preventDefault()
    createCourse(form)
      .then(res => {
        setCourses(prev => [...prev, res.data])
        setShowForm(false)
        setForm({ course_name: '', course_code: '', course_description: '' })
      })
      .catch(() => setError('Failed to create course'))
  }

  if (loading) return <p>Loading...</p>
  if (error) return <p>{error}</p>

  return (
    <div>
      <h1>Courses</h1>
      <button onClick={() => setShowForm(prev => !prev)}>+ New Course</button>

      {showForm && (
        <form onSubmit={handleSubmit}>
          <input
            placeholder="Course Name"
            value={form.course_name}
            onChange={e => setForm(prev => ({ ...prev, course_name: e.target.value }))}
            required
          />
          <input
            placeholder="Course Code"
            value={form.course_code}
            onChange={e => setForm(prev => ({ ...prev, course_code: e.target.value }))}
            required
          />
          <input
            placeholder="Description (optional)"
            value={form.course_description}
            onChange={e => setForm(prev => ({ ...prev, course_description: e.target.value }))}
          />
          <button type="submit">Create</button>
          <button type="button" onClick={() => setShowForm(false)}>Cancel</button>
        </form>
      )}

      {courses.length === 0 && <p>No courses yet.</p>}

      {courses.map(course => (
        <div key={course.course_id}>
          <p>{course.course_code} — {course.course_name}</p>
          <button onClick={() => navigate(`/courses/${course.course_id}/banks`)}>
            Question Banks
          </button>
          <button onClick={() => loadOfferings(course.course_id)}>
            View Offerings
          </button>

          {offeringsByCourse[course.course_id] && (
            offeringsByCourse[course.course_id].length === 0 ? (
              <p>No offerings yet.</p>
            ) : (
              offeringsByCourse[course.course_id].map(offering => (
                <div key={offering.offering_id}>
                  <span>{offeringLabel(offering)}</span>
                  <button
                    onClick={() => navigate(`/offerings/${offering.offering_id}/roster`)}
                  >
                    Manage Roster
                  </button>
                </div>
              ))
            )
          )}
        </div>
      ))}
    </div>
  )
}
