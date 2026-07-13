import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { fetchCourse, fetchCourseOfferings } from '../api/courses'
import StatusBadge from '../components/common/StatusBadge'
import styles from './CourseOfferingDetail.module.css'

export default function CourseOfferingDetail() {
  const { courseId, offeringId } = useParams()
  const navigate = useNavigate()
  const [course, setCourse] = useState(null)
  const [offering, setOffering] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadOfferingWorkspace() {
      setLoading(true)
      setError('')

      try {
        const [courseResponse, offeringsResponse] = await Promise.all([
          fetchCourse(courseId),
          fetchCourseOfferings(courseId),
        ])

        const selectedOffering = offeringsResponse.data.find(
          (item) => String(item.offering_id) === String(offeringId)
        )

        if (!selectedOffering) {
          setError('Course offering not found.')
          return
        }

        setCourse(courseResponse.data)
        setOffering(selectedOffering)
      } catch {
        setError('Failed to load course offering workspace.')
      } finally {
        setLoading(false)
      }
    }

    loadOfferingWorkspace()
  }, [courseId, offeringId])

  if (loading) return <p>Loading offering workspace...</p>
  if (error) return <p role="alert">{error}</p>

  const workspaceLinks = [
    {
      title: 'Student Roster',
      description: 'Manage students for this specific course offering.',
      to: `/offerings/${offeringId}/roster?courseId=${courseId}`,
    },
    {
      title: 'Question Banks',
      description: 'View question banks connected to this course offering.',
      to: `/courses/${courseId}/banks?offeringId=${offeringId}`,
    },
    {
      title: 'Exams',
      description: 'Create and manage exams for this offering.',
      to: `/exams?courseId=${courseId}&offeringId=${offeringId}`,
    },
  ]

  return (
    <div className={styles.page}>
      <button
        type="button"
        className={styles.backButton}
        onClick={() => navigate(`/courses/${courseId}`)}
      >
        Back to Course
      </button>

      <section className={styles.hero}>
        <div className={styles.code}>{course.course_code}</div>
        <h1>
          {offering.term} {offering.year}
        </h1>
        <p>{course.course_name}</p>
        <div className={styles.meta}>
          <span className={styles.metaPill}>Section {offering.section}</span>
          <span className={styles.metaPill}>{offering.start_date || 'No start date'} - {offering.end_date || 'No end date'}</span>
          <StatusBadge status={offering.status} />
        </div>
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <h2>Offering Workspace</h2>
          <p>Open tools and workflows scoped to this specific course offering.</p>
        </div>

        <div className={styles.workspaceGrid}>
          {workspaceLinks.map((link) => (
            <Link key={link.title} to={link.to} className={styles.workspaceCard}>
              <h3>{link.title}</h3>
              <p>{link.description}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
