// This is a temporary template file and will be updated.
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourses } from '../api/courses'

export default function Courses() {
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    fetchCourses()
      .then(res => setCourses(res.data))
      .catch(() => setError('Failed to load courses'))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <p>Loading...</p>
  if (error) return <p>{error}</p>

  if (courses.length === 0) {
    return (
      <div>
        <h1>Courses</h1>
        <p>No courses yet.</p>
      </div>
    )
  }

  return (
    <div>
      <h1>Courses</h1>
      {courses.map(course => (
        <div key={course.course_id}>
          <p>{course.course_code} — {course.course_name}</p>
          <button onClick={() => navigate(`/courses/${course.course_id}/banks`)}>
            Question Banks
          </button>
        </div>
      ))}
    </div>
  )
}
