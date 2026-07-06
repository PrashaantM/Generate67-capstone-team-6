import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { fetchCourse } from '../api/courses'
import styles from './CourseDetail.module.css'

export default function CourseDetail() {
  const { courseId } = useParams()
  const navigate = useNavigate()
  const [course, setCourse] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    setError('')

    fetchCourse(courseId)
      .then((response) => setCourse(response.data))
      .catch(() => setError('Failed to load course.'))
      .finally(() => setLoading(false))
  }, [courseId])

  if (loading) return <p>Loading course...</p>
  if (error) return <p role="alert">{error}</p>

  return (
    <div className={styles.page}>
      <button className={styles.backButton} onClick={() => navigate('/courses')}>
        Back to Courses
      </button>

      <section className={styles.card}>
        <div className={styles.code}>{course.course_code}</div>
        <h1>{course.course_name}</h1>
        <p>{course.course_description || 'No description added.'}</p>
        <span className={styles.badge}>{course.status}</span>
      </section>

      <section className={styles.nextSteps}>
        <h2>Course workspace</h2>
        <p>
          Course offerings, terms, sections, rosters, and question banks can be
          connected from this course in later PRs.
        </p>
      </section>
    </div>
  )
}